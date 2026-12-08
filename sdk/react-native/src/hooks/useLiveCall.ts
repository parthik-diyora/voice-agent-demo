// A hands-free voice call: the microphone stays open, the server notices when the user has
// finished, answers from the manual and speaks; talking over the answer stops it.
// Needs the @docvoice/live-audio native module (a development or release build, not Expo Go)
// and a server with live calls enabled (VoiceConfig.live).
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { requestRecordingPermissionsAsync } from "expo-audio";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { liveAudio } from "@docvoice/live-audio";
import type { Lang, LiveCall, LiveServerEvent } from "@docvoice/core";
import { useDocVoice } from "../context";

/**
 * idle: not started · starting: connecting · listening: waiting for the user ·
 * hearing: the user is talking · thinking: looking up the answer · speaking: the answer is playing ·
 * reconnecting: the network dropped · ended: the call is over
 */
export type LiveCallState = "idle" | "starting" | "listening" | "hearing" | "thinking" | "speaking" | "reconnecting" | "ended";

export interface LiveTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  lang?: Lang;
  /** The answer was cut off by the user talking over it. */
  cut?: boolean;
}

export interface UseLiveCallOptions {
  /** null or undefined: detect the language from speech. */
  lang?: Lang | null;
  voice?: string;
  /**
   * Talk over the answer to stop it. Default: on when the phone cancels echo (almost all phones);
   * off on emulators and phones without it, where the microphone hears the answer itself and cuts it
   * off. When off, tap to stop the answer.
   */
  bargeIn?: boolean;
  /** Called when the call ends, e.g. to reload the chat with the new messages. */
  onEnded?: () => void;
}

const KEEP_AWAKE_TAG = "docvoice-live";

/** Whether this build can make live calls (the server must allow them too: VoiceConfig.live). */
export const liveCallsSupported = !!liveAudio;

/** Talking over the answer works only when the phone removes the answer's own voice from the microphone. */
const defaultBargeIn = liveAudio?.echoCancelling() ?? true;

export function useLiveCall(sessionId: string, opts: UseLiveCallOptions = {}) {
  const { client, strings } = useDocVoice();
  const [state, setState] = useState<LiveCallState>("idle");
  const [turns, setTurns] = useState<LiveTurn[]>([]);
  const [partial, setPartial] = useState("");
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useRef<LiveCall | null>(null);
  const subs = useRef<{ remove(): void }[]>([]);
  const levelRef = useRef(0);
  /** Reply audio is playing on the phone. */
  const playing = useRef(false);
  /** A reply is on its way (from the finished question until its last audio). */
  const replying = useRef(false);
  /** All audio of the current reply has arrived. */
  const audioDone = useRef(false);
  const answerId = useRef<string | null>(null);
  /** Bumped by end(): a start() still waiting for the permission dialog then gives up. */
  const attempt = useRef(0);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const bargeIn = opts.bargeIn ?? defaultBargeIn;

  /** What the call is doing now, from the flags above. */
  const settle = useCallback(() => {
    setState((s) => {
      if (s === "ended" || s === "idle" || s === "starting" || s === "reconnecting") return s;
      if (playing.current) return "speaking";
      if (replying.current && !audioDone.current) return "thinking";
      return s === "hearing" ? s : "listening";
    });
  }, []);

  const stopAudio = () => {
    subs.current.forEach((s) => s.remove());
    subs.current = [];
    liveAudio?.stop();
    playing.current = false;
    deactivateKeepAwake(KEEP_AWAKE_TAG);
  };

  const end = useCallback(() => {
    attempt.current++;
    const c = call.current;
    call.current = null;
    c?.close();
    stopAudio();
    replying.current = false;
    setPartial("");
    setLevel(0);
    setState((s) => (s === "idle" ? s : "ended"));
    if (c) optsRef.current.onEnded?.();
  }, []);

  const onEvent = useCallback(
    (e: LiveServerEvent) => {
      switch (e.type) {
        case "ready":
          setError(null);
          setState((s) => (s === "starting" || s === "reconnecting" ? "listening" : s));
          return settle();
        case "speech":
          if (e.active && !playing.current) setState("hearing");
          if (!e.active) setState((s) => (s === "hearing" ? "listening" : s));
          return;
        case "partial":
          setPartial(e.text);
          // Talking over the answer: stop it here at once; the server stops sending it too.
          if (playing.current && bargeIn) {
            liveAudio?.flush();
            playing.current = false;
          }
          if (!playing.current) setState("hearing");
          return;
        case "user":
          setPartial("");
          replying.current = true;
          audioDone.current = false;
          answerId.current = null;
          setTurns((t) => [...t, { id: `u${Date.now()}`, role: "user", text: e.text, lang: e.lang }]);
          setState(playing.current ? "speaking" : "thinking");
          return;
        case "token": {
          let id = answerId.current;
          if (!id) {
            id = answerId.current = `a${Date.now()}`;
            const first = e.text;
            setTurns((t) => [...t, { id: id!, role: "assistant", text: first }]);
          } else setTurns((t) => t.map((x) => (x.id === id ? { ...x, text: x.text + e.text } : x)));
          return;
        }
        case "meta":
          return;
        case "reply_done": {
          const id = answerId.current;
          const saved = e.assistantMessage;
          setTurns((t) => t.map((x) => (x.id === id ? { ...x, text: saved.content, lang: saved.lang } : x)));
          return;
        }
        case "audio_done":
          audioDone.current = true;
          if (!playing.current) replying.current = false;
          return settle();
        case "interrupted": {
          liveAudio?.flush();
          playing.current = false;
          replying.current = false;
          const id = answerId.current;
          if (id) setTurns((t) => t.map((x) => (x.id === id ? { ...x, cut: true } : x)));
          answerId.current = null;
          setState((s) => (s === "speaking" || s === "thinking" ? "listening" : s));
          return;
        }
        case "error":
          setError(e.message);
          if (e.fatal) end();
          else {
            replying.current = false;
            settle();
          }
          return;
      }
    },
    [bargeIn, end, settle],
  );

  const start = useCallback(async () => {
    if (call.current) return;
    if (!liveAudio) {
      setError(strings.liveUnavailable);
      return;
    }
    setError(null);
    setTurns([]);
    setPartial("");
    setState("starting");
    const mine = ++attempt.current;
    const perm = await requestRecordingPermissionsAsync().catch(() => null);
    if (mine !== attempt.current) return; // ended (or closed) while the dialog was open
    if (!perm?.granted) {
      setError(strings.micDenied);
      setState("idle");
      return;
    }
    playing.current = false;
    replying.current = false;
    audioDone.current = false;

    const c = client.live.connect(
      sessionId,
      {
        onEvent,
        onAudio: (pcm) => {
          if (call.current !== c) return;
          liveAudio!.play(pcm);
          if (!playing.current) {
            playing.current = true;
            setState("speaking");
          }
        },
        onConnection: (s) => {
          if (call.current !== c) return;
          if (s === "reconnecting") {
            liveAudio?.flush();
            playing.current = false;
            setState("reconnecting");
          } else if (s === "closed") end();
        },
      },
      { lang: optsRef.current.lang ?? null, voice: optsRef.current.voice, bargeIn },
    );
    call.current = c;

    subs.current = [
      liveAudio.onMicData((pcm, lvl) => {
        levelRef.current = lvl;
        c.sendAudio(pcm);
      }),
      liveAudio.onPlaybackEnd(() => {
        playing.current = false;
        if (audioDone.current) replying.current = false;
        settle();
      }),
      liveAudio.onInterruption(() => {
        setError(strings.liveFocusLost);
        end();
      }),
    ];
    try {
      await liveAudio.start();
      liveAudio.setMuted(false);
      setMuted(false);
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    } catch (e: any) {
      setError(e?.message ?? strings.liveUnavailable);
      end();
    }
  }, [bargeIn, client, end, onEvent, sessionId, settle, strings]);

  /** Stop the answer now (tap instead of talking over it). */
  const interrupt = useCallback(() => {
    liveAudio?.flush();
    playing.current = false;
    call.current?.interrupt();
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      liveAudio?.setMuted(next);
      call.current?.setMuted(next);
      if (next) levelRef.current = 0;
      return next;
    });
  }, []);

  /** A typed question during the call. */
  const sendText = useCallback((text: string) => {
    const t = text.trim();
    if (!t || !call.current) return;
    liveAudio?.flush();
    playing.current = false;
    call.current.sendText(t);
  }, []);

  const setLang = useCallback((lang: Lang | null) => call.current?.setLang(lang), []);

  // The level meter, at most 10 updates a second.
  useEffect(() => {
    if (state === "idle" || state === "ended") return;
    const t = setInterval(() => setLevel(levelRef.current), 100);
    return () => clearInterval(t);
  }, [state]);

  // Leaving the app ends the call (the microphone cannot stay open in the background).
  // Only a connected call: Android's microphone permission dialog also sends the app to "background".
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "background" && call.current && end());
    return () => sub.remove();
  }, [end]);

  useEffect(() => () => end(), [end]);

  return {
    state, turns, partial, level, muted, error, start, end, interrupt, toggleMute, sendText, setLang,
    /** Whether talking over the answer stops it in this call (otherwise: tap). */
    bargeIn,
    clearError: () => setError(null),
  };
}
