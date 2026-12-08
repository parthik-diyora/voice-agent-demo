// Voice questions and spoken answers.
//   Speech to text: record with expo-audio, send to the server (POST /voice/stt).
//   Text to speech: the server's voice when it has one (Sarvam, natural Hindi / Gujarati),
//   otherwise the phone's own voice (expo-speech).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  RecordingPresets, createAudioPlayer, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type AudioPlayer,
} from "expo-audio";
import * as Speech from "expo-speech";
import { File, Paths } from "expo-file-system";
import { speakableText, type Lang, type VoiceConfig } from "@docvoice/core";
import { useDocVoice } from "../context";
import { message } from "./useAuth";

const BCP47: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };

export type VoiceState = "idle" | "recording" | "transcribing";

export function useVoice() {
  const { client, strings } = useDocVoice();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<VoiceState>("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<VoiceConfig | null>(null);
  const player = useRef<AudioPlayer | null>(null);
  const speakToken = useRef(0);

  useEffect(() => {
    client.voice.config().then(setConfig).catch(() => setConfig(null));
  }, [client]);

  /** Start listening. Returns false when the microphone permission was refused. */
  const startRecording = useCallback(async () => {
    setError(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError(strings.micDenied);
      return false;
    }
    await stopSpeakingNow();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setState("recording");
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder, strings]);

  /** Stop listening and return what was said ("" when nothing was understood). */
  const stopRecording = useCallback(
    async (lang?: Lang): Promise<string> => {
      if (state !== "recording") return "";
      setState("transcribing");
      try {
        await recorder.stop();
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        const uri = recorder.uri;
        if (!uri) return "";
        const r = await client.voice.transcribe({ uri, name: "speech.m4a", type: "audio/mp4" }, lang);
        return r.text?.trim() ?? "";
      } catch (e) {
        console.warn("[docvoice] transcription failed:", (e as Error)?.message);
        setError(message(e));
        return "";
      } finally {
        setState("idle");
      }
    },
    [client, recorder, state],
  );

  async function stopSpeakingNow() {
    speakToken.current++;
    player.current?.remove();
    player.current = null;
    await Speech.stop().catch(() => {});
    setSpeakingId(null);
  }

  /** Read an answer aloud. `id` marks which message is being read (for its button). */
  const speak = useCallback(
    async (id: string, text: string, lang: Lang) => {
      await stopSpeakingNow();
      const token = speakToken.current;
      const clean = speakableText(text).slice(0, 2900);
      if (!clean) return;
      setSpeakingId(id);
      const done = () => {
        if (token === speakToken.current) setSpeakingId(null);
      };
      if (config?.serverTts) {
        try {
          const { data } = await client.voice.synthesize(clean, lang);
          if (token !== speakToken.current) return;
          const file = new File(Paths.cache, `docvoice-tts-${Date.now()}.mp3`);
          await file.write(new Uint8Array(data));
          await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
          const p = createAudioPlayer({ uri: file.uri });
          player.current = p;
          p.addListener("playbackStatusUpdate", (s) => {
            if (!s.didJustFinish) return;
            p.remove();
            if (player.current === p) player.current = null;
            file.delete();
            done();
          });
          p.play();
          return;
        } catch (e) {
          console.warn("[docvoice] server voice failed, using the phone's voice", e);
        }
      }
      Speech.speak(clean, { language: BCP47[lang], onDone: done, onStopped: done, onError: done });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, config],
  );

  const stopSpeaking = useCallback(() => {
    void stopSpeakingNow();
  }, []);

  useEffect(
    () => () => {
      speakToken.current++;
      player.current?.remove();
      Speech.stop().catch(() => {});
    },
    [],
  );

  return {
    /** The server can turn speech into text. */
    canRecord: !!config?.serverStt,
    state,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking,
    speakingId,
    error,
    clearError: () => setError(null),
  };
}
