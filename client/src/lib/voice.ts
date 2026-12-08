// Voice I/O with two interchangeable backends:
//  - "browser": Web Speech API (SpeechRecognition + speechSynthesis), free, no keys.
//  - "server":  MediaRecorder -> POST /api/voice/stt, and POST /api/voice/tts -> <audio>.
// The server path activates automatically when the backend voice provider supports it
// (GET /api/voice/config), so a new STT/TTS model only needs backend work.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { bcp47 } from "./i18n";
import type { Lang, VoiceConfig } from "./types";

/* ------------------------------------------------------------------ */
/* Text cleanup for speech                                             */
/* ------------------------------------------------------------------ */

export function speakableText(md: string): string {
  return md
    .replace(/\[(?:p(?:age)?|d(?:rawing)?)\.?\s*\d+(?:\s*[,\-–]\s*\d+)*\]/gi, "") // citations (manual and drawing pages)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`#>|]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/\n{2,}/g, ".\n")
    .trim();
}

/** Split into sentence-sized pieces: Chrome stops long utterances after ~15s. */
function splitForSpeech(text: string): string[] {
  const parts = text.split(/(?<=[.!?।\n])\s+/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (p.length <= 220) out.push(p);
    else out.push(...(p.match(/.{1,200}(\s|,|$)/g) ?? [p]).map((s) => s.trim()).filter(Boolean));
  }
  return out;
}

/**
 * For speaking an answer while it is still streaming: returns how many characters at the
 * start of `text` form complete sentences (0 if none yet). Never cuts inside a "[p. 12]"
 * citation or after a list number like "1.".
 */
export function completeSentenceEnd(text: string): number {
  let end = 0;
  for (const m of text.matchAll(/[.!?।](?=\s)|\n/g)) {
    const i = m.index;
    const line = text.slice(text.lastIndexOf("\n", i - 1) + 1, i);
    if (m[0] === "." && /^\s*\d+$/.test(line)) continue; // "1." list marker
    const head = text.slice(0, i + 1);
    if (head.lastIndexOf("[") > head.lastIndexOf("]")) continue; // inside a citation
    end = i + 1;
  }
  return end;
}

/* ------------------------------------------------------------------ */
/* Browser capabilities                                                */
/* ------------------------------------------------------------------ */

const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const browserSttSupported = !!SR;
export const browserTtsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

let voicesCache: SpeechSynthesisVoice[] = [];
function loadVoices(): SpeechSynthesisVoice[] {
  if (!browserTtsSupported) return [];
  const v = window.speechSynthesis.getVoices();
  if (v.length) voicesCache = v;
  return voicesCache;
}
if (browserTtsSupported) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = () => loadVoices();
}

/** Choose the most natural-sounding voice for a language. */
export function pickVoice(lang: Lang, preferredName?: string): SpeechSynthesisVoice | undefined {
  const voices = loadVoices();
  if (preferredName) {
    const v = voices.find((x) => x.name === preferredName);
    if (v && v.lang.toLowerCase().startsWith(lang)) return v;
  }
  const tag = bcp47(lang).toLowerCase();
  const candidates = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online/i.test(v.name) ? 4 : 0) +
    (/google/i.test(v.name) ? 2 : 0) +
    (v.lang.toLowerCase().replace("_", "-") === tag ? 1 : 0) +
    (/female|swara|dhwani|neerja|heera|kalpana/i.test(v.name) ? 0.5 : 0);
  return candidates.sort((a, b) => score(b) - score(a))[0];
}

export function voicesFor(lang: Lang): SpeechSynthesisVoice[] {
  return loadVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
}

/* ------------------------------------------------------------------ */
/* useVoiceConfig                                                      */
/* ------------------------------------------------------------------ */

export function useVoiceConfig(): VoiceConfig {
  const [cfg, setCfg] = useState<VoiceConfig>({ stt: "browser", tts: "browser", serverStt: false, serverTts: false });
  useEffect(() => {
    api.voiceConfig().then(setCfg).catch(() => {});
  }, []);
  return cfg;
}

/* ------------------------------------------------------------------ */
/* Speech input                                                        */
/* ------------------------------------------------------------------ */

export type ListenState = "idle" | "listening" | "transcribing";

/** Voice-activity detection tuning for server STT recording. */
const VAD = {
  tickMs: 50,
  /** Silence after speech that ends the turn. */
  endSilenceMs: 1200,
  /** Speech needed before we count it as the user talking (ignores clicks/coughs). */
  minSpeechMs: 250,
  /** Give up if nothing is said within this time. */
  noSpeechTimeoutMs: 8000,
  /** Sarvam's sync STT accepts up to 30 s. */
  maxMs: 28000,
  /** RMS floor; the live threshold adapts to background noise above this. */
  minThreshold: 0.012,
};

export function useSpeechInput(opts: {
  serverStt: boolean;
  onFinal: (text: string, lang?: Lang) => void;
  onError?: (msg: string) => void;
  /** Called when listening ended because nobody spoke (no error toast needed). */
  onNoSpeech?: () => void;
}) {
  const [state, setState] = useState<ListenState>("idle");
  const [interim, setInterim] = useState("");
  const [level, setLevel] = useState(0);
  /** True once the user has started talking in this turn. */
  const [hearing, setHearing] = useState(false);
  const recRef = useRef<any>(null);
  const mediaRef = useRef<{ rec: MediaRecorder; stream: MediaStream; ctx: AudioContext; timer: number; forced?: boolean } | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const supported = opts.serverStt ? typeof MediaRecorder !== "undefined" : browserSttSupported;

  const stopMeter = () => {
    const m = mediaRef.current;
    if (!m) return;
    clearInterval(m.timer);
    m.stream.getTracks().forEach((t) => t.stop());
    m.ctx.close().catch(() => {});
    mediaRef.current = null;
    setLevel(0);
    setHearing(false);
  };

  const start = useCallback(async (lang: Lang, fixed = false) => {
    if (state !== "idle") return;
    setInterim("");
    setHearing(false);
    finalRef.current = "";
    interimRef.current = "";

    if (optsRef.current.serverStt) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const rec = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = async () => {
          const forced = mediaRef.current?.forced; // user tapped "send"
          stopMeter();
          if (!spoke && !forced) {
            // Nobody talked: don't upload silence.
            setState("idle");
            optsRef.current.onNoSpeech?.();
            return;
          }
          setState("transcribing");
          try {
            const { text, lang: heard } = await api.stt(new Blob(chunks, { type: rec.mimeType }), fixed ? lang : undefined);
            setState("idle");
            if (text?.trim()) optsRef.current.onFinal(text.trim(), (heard as Lang) || undefined);
            else optsRef.current.onError?.("I didn't catch that. Please try again.");
          } catch (e: any) {
            setState("idle");
            optsRef.current.onError?.(e.message);
          }
        };
        // Voice-activity detection: end the turn automatically when the user pauses.
        const t0 = performance.now();
        let noise = VAD.minThreshold / 2; // running background-noise estimate
        let speechMs = 0;
        let silenceMs = 0;
        let spoke = false;
        const tick = () => {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          setLevel(Math.min(1, rms * 12));
          const threshold = Math.max(VAD.minThreshold, noise * 2.5);
          if (rms > threshold) {
            speechMs += VAD.tickMs;
            silenceMs = 0;
            if (!spoke && speechMs >= VAD.minSpeechMs) {
              spoke = true;
              setHearing(true);
            }
          } else {
            noise = noise * 0.95 + rms * 0.05; // adapt only on quiet frames
            if (!spoke) speechMs = Math.max(0, speechMs - VAD.tickMs);
            silenceMs += VAD.tickMs;
          }
          const elapsed = performance.now() - t0;
          const done =
            (spoke && silenceMs >= VAD.endSilenceMs) || elapsed >= VAD.maxMs || (!spoke && elapsed >= VAD.noSpeechTimeoutMs);
          if (done && rec.state === "recording") rec.stop();
        };
        mediaRef.current = { rec, stream, ctx, timer: window.setInterval(tick, VAD.tickMs) };
        rec.start();
        setState("listening");
      } catch {
        optsRef.current.onError?.("Microphone permission denied.");
      }
      return;
    }

    if (!SR) {
      optsRef.current.onError?.("Speech recognition isn't supported in this browser. Please use Chrome or Edge.");
      return;
    }
    const rec = new SR();
    rec.lang = bcp47(lang);
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      let fin = "";
      let tmp = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else tmp += r[0].transcript;
      }
      finalRef.current = fin;
      interimRef.current = (fin + " " + tmp).trim();
      setInterim(interimRef.current);
      setHearing(true);
      setLevel(0.4 + Math.random() * 0.6);
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech") optsRef.current.onNoSpeech?.();
      else if (e.error === "not-allowed") optsRef.current.onError?.("Microphone permission denied.");
      else if (e.error === "language-not-supported") optsRef.current.onError?.("This browser can't recognise that language. Try Chrome or Edge.");
      else if (e.error !== "aborted") optsRef.current.onError?.(`Speech recognition error: ${e.error}`);
    };
    rec.onend = () => {
      recRef.current = null;
      setState("idle");
      setLevel(0);
      setHearing(false);
      const text = (finalRef.current || "").trim();
      if (text) optsRef.current.onFinal(text);
    };
    recRef.current = rec;
    try {
      rec.start();
      setState("listening");
    } catch (e: any) {
      optsRef.current.onError?.(e.message);
    }
  }, [state]);

  /** Stop and submit what was heard. */
  const stop = useCallback(() => {
    if (recRef.current) {
      // Promote the latest interim text so a tap-to-stop doesn't lose words.
      if (!finalRef.current && interimRef.current) finalRef.current = interimRef.current;
      recRef.current.stop();
    }
    if (mediaRef.current?.rec.state === "recording") {
      mediaRef.current.forced = true;
      mediaRef.current.rec.stop();
    }
  }, []);

  /** Stop and discard. */
  const cancel = useCallback(() => {
    finalRef.current = "";
    if (recRef.current) recRef.current.abort();
    if (mediaRef.current) {
      mediaRef.current.rec.onstop = null;
      mediaRef.current.rec.stop();
      stopMeter();
    }
    setState("idle");
    setInterim("");
  }, []);

  useEffect(() => () => cancel(), [cancel]);

  return { state, interim, level, hearing, supported, start, stop, cancel };
}

/* ------------------------------------------------------------------ */
/* Speech output                                                       */
/* ------------------------------------------------------------------ */

export type PlayState = "idle" | "loading" | "playing" | "paused";

export function useSpeechOutput(opts: {
  serverTts: boolean;
  rate: number;
  voiceNames: Partial<Record<Lang, string>>;
  /** Chosen server TTS voice per language (optional). */
  serverVoices?: Partial<Record<Lang, string>>;
  onEnd?: () => void;
}) {
  const [state, setState] = useState<PlayState>("idle");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sessionRef = useRef(0);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const finish = (session: number) => {
    if (session !== sessionRef.current) return;
    setState("idle");
    setActiveId(null);
    optsRef.current.onEnd?.();
  };

  const stop = useCallback(() => {
    sessionRef.current++;
    if (browserTtsSupported) window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    setState("idle");
    setActiveId(null);
  }, []);

  /**
   * Start a speech session that can be fed text over time (used to speak an answer while it
   * is still streaming). Call push() with speakable text as it becomes available, end() when
   * no more is coming; onEnd fires after the last piece has been spoken.
   */
  const begin = useCallback(
    (id: string, lang: Lang) => {
      stop();
      const session = ++sessionRef.current;
      const live = () => session === sessionRef.current;
      setActiveId(id);
      setWarning(null);

      const queue: string[] = [];
      let ended = false;
      let wake: (() => void) | null = null;
      /** Next piece to speak; waits for more text, resolves null once ended and drained. */
      const nextText = async (maxChars: number): Promise<string | null> => {
        while (!queue.length) {
          if (ended || !live()) return null;
          await new Promise<void>((r) => (wake = r));
          wake = null;
        }
        // Group waiting sentences (fewer requests, more natural intonation).
        let out = queue.shift()!;
        while (queue.length && out.length + queue[0].length + 1 <= maxChars) out += " " + queue.shift();
        return out;
      };

      const runServer = async () => {
        // Pipeline: play chunk i while chunk i+1 is being synthesized.
        setState("loading");
        const fetchNext = (maxChars: number) => {
          const p = nextText(maxChars).then((t) => (t === null ? null : api.tts(t, lang, optsRef.current.serverVoices?.[lang])));
          p.catch(() => {}); // surfaced when awaited below
          return p;
        };
        const playBlob = (blob: Blob) =>
          new Promise<void>((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audio.playbackRate = optsRef.current.rate;
            audioRef.current = audio;
            const done = () => {
              URL.revokeObjectURL(url);
              resolve();
            };
            audio.onended = done;
            audio.onerror = done;
            audio.play().then(() => setState("playing"), reject);
          });
        try {
          // The first sentence goes alone so audio starts as early as possible.
          let next = fetchNext(0);
          for (;;) {
            const blob = await next;
            if (!live()) return;
            if (!blob) break;
            next = fetchNext(300);
            await playBlob(blob);
            if (!live()) return;
          }
          audioRef.current = null;
        } catch (e: any) {
          if (!live()) return;
          setWarning(e.message);
        }
        finish(session);
      };

      const runBrowser = async () => {
        if (!browserTtsSupported) {
          setWarning("Speech output isn't supported in this browser.");
          return finish(session);
        }
        const voice = pickVoice(lang, optsRef.current.voiceNames[lang]);
        if (!voice) {
          setWarning(
            `No ${lang === "gu" ? "Gujarati" : lang === "hi" ? "Hindi" : "English"} voice is installed in this browser. ` +
              `Microsoft Edge includes natural Hindi & Gujarati voices.`,
          );
        }
        const synth = window.speechSynthesis;
        synth.cancel();
        setState("playing");
        for (;;) {
          // Sentence-sized utterances: Chrome stops long ones after ~15s.
          const piece = await nextText(0);
          if (!live()) return;
          if (piece === null) break;
          await new Promise<void>((resolve) => {
            const u = new SpeechSynthesisUtterance(piece);
            u.lang = voice?.lang ?? bcp47(lang);
            if (voice) u.voice = voice;
            u.rate = optsRef.current.rate;
            u.pitch = 1;
            u.onend = () => resolve();
            u.onerror = () => resolve();
            synth.speak(u);
          });
          if (!live()) return;
        }
        finish(session);
      };

      void (optsRef.current.serverTts ? runServer() : runBrowser());

      return {
        /** Queue speakable text (already cleaned with speakableText). */
        push(text: string) {
          if (!live() || ended) return;
          queue.push(...splitForSpeech(text));
          wake?.();
        },
        end() {
          ended = true;
          wake?.();
        },
        /** The message got its permanent id; keep the "playing" highlight on it. */
        rename(newId: string) {
          if (live()) setActiveId((cur) => (cur === id ? newId : cur));
        },
      };
    },
    [stop],
  );

  /** Speak a complete message. */
  const speak = useCallback(
    (id: string, markdown: string, lang: Lang) => {
      const text = speakableText(markdown);
      if (!text) return stop();
      const s = begin(id, lang);
      s.push(text);
      s.end();
    },
    [begin, stop],
  );

  const pause = useCallback(() => {
    if (audioRef.current) audioRef.current.pause();
    else if (browserTtsSupported) window.speechSynthesis.pause();
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    if (audioRef.current) void audioRef.current.play();
    else if (browserTtsSupported) window.speechSynthesis.resume();
    setState("playing");
  }, []);

  useEffect(() => () => stop(), [stop]);

  return { state, activeId, warning, speak, begin, pause, resume, stop, clearWarning: () => setWarning(null) };
}
