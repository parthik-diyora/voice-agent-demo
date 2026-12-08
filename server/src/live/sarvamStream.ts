// Sarvam's streaming APIs, as used by a live voice call.
//   Speech-to-text: wss://api.sarvam.ai/speech-to-text-realtime/ws  (VAD, partial + final transcripts)
//   Text-to-speech: wss://api.sarvam.ai/text-to-speech/ws            (raw 16 kHz PCM out)
// Audio in both directions is 16 kHz, mono, 16-bit little-endian PCM.
import WebSocket from "ws";
import { config } from "../config.js";
import type { Lang } from "../store.js";
import { SARVAM_VOICES } from "../voice/sarvamVoices.js";

const LANG_CODE: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };
export const SAMPLE_RATE = 16000;
/** Sarvam recommends ~100 ms of audio per message. */
const FRAME_BYTES = 3200;

export function langFromCode(code: string | undefined): Lang | undefined {
  if (!code) return undefined;
  if (code.startsWith("gu")) return "gu";
  if (code.startsWith("hi")) return "hi";
  if (code.startsWith("en")) return "en";
  return undefined;
}

export interface SttEvents {
  onSpeechStart?: () => void;
  onPartial?: (text: string) => void;
  onSpeechEnd?: () => void;
  onFinal?: (text: string, lang: Lang | undefined) => void;
  onError?: (message: string, fatal: boolean) => void;
  onClose?: () => void;
}

/** One speech-to-text stream. Feed it PCM with send(); it reports speech start/end and transcripts. */
export class SttStream {
  private ws: WebSocket;
  private pending: Buffer[] = [];
  private pendingBytes = 0;
  private open = false;
  closed = false;

  constructor(lang: Lang | undefined, private ev: SttEvents) {
    const q = new URLSearchParams({
      language_code: lang ? LANG_CODE[lang] : "auto",
      model: "saaras:v4",
      stream_type: "fast",
      // Keeps "E30", "EC160A" and other codes in Latin script, as the upload STT does.
      mode: config.sarvam.sttMode || "codemix",
      encoding: "linear16",
      sample_rate: String(SAMPLE_RATE),
      silence_duration_ms: String(config.live.endSilenceMs),
    });
    this.ws = new WebSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${q}`, { headers: { "api-subscription-key": config.sarvam.key } });
    this.ws.on("open", () => {
      this.open = true;
      this.drain();
    });
    this.ws.on("unexpected-response", (_req, res) => {
      ev.onError?.(`Speech recognition refused the connection (${res.statusCode})`, true);
    });
    this.ws.on("message", (raw) => this.onMessage(String(raw)));
    this.ws.on("error", (e) => ev.onError?.(`Speech recognition: ${e.message}`, false));
    this.ws.on("close", () => {
      this.closed = true;
      this.open = false;
      ev.onClose?.();
    });
  }

  private onMessage(raw: string) {
    let m: any;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    switch (m.event) {
      case "vad.speech_start":
        return this.ev.onSpeechStart?.();
      case "vad.speech_end":
        return this.ev.onSpeechEnd?.();
      case "transcript.partial":
        return this.ev.onPartial?.(String(m.text ?? ""));
      case "transcript.final":
        return this.ev.onFinal?.(String(m.text ?? "").trim(), langFromCode(m.language));
      case "error":
        return this.ev.onError?.(String(m.message ?? m.code ?? "Speech recognition error"), !!m.is_fatal);
    }
  }

  /** Queue PCM; it goes out in ~100 ms frames. Up to 2 s is kept while the stream connects. */
  send(pcm: Buffer) {
    if (this.closed) return;
    this.pending.push(pcm);
    this.pendingBytes += pcm.length;
    while (!this.open && this.pendingBytes > SAMPLE_RATE * 2 * 2) this.pendingBytes -= this.pending.shift()!.length;
    if (this.open) this.drain();
  }

  private drain() {
    if (this.pendingBytes < FRAME_BYTES) return;
    const all = Buffer.concat(this.pending);
    let at = 0;
    // Sarvam caps one message at 500 ms (16 000 bytes).
    while (all.length - at >= FRAME_BYTES) {
      const n = Math.min(all.length - at, 16000) & ~1; // whole 16-bit samples
      this.ws.send(JSON.stringify({ event: "audio_input", audio: all.subarray(at, at + n).toString("base64") }));
      at += n;
    }
    this.pending = at < all.length ? [all.subarray(at)] : [];
    this.pendingBytes = all.length - at;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      if (this.open) this.ws.send(JSON.stringify({ event: "end" }));
      this.ws.close();
    } catch {
      this.ws.terminate();
    }
  }
}

/**
 * One assistant reply spoken by text-to-speech. push() sentences as they are written, end()
 * after the last one; `done` resolves once all audio has arrived. cancel() stops at once
 * (Sarvam has no cancel message, so the socket is closed).
 */
export class TtsStream {
  private ws: WebSocket;
  private queue: string[] = [];
  private open = false;
  private ended = false;
  private finished = false;
  private lastAudio = Date.now();
  private finalAfterEnd = false;
  private timer: NodeJS.Timeout | undefined;
  private resolveDone!: () => void;
  readonly done: Promise<void>;

  constructor(lang: Lang, voice: string | undefined, onAudio: (pcm: Buffer) => void, onError: (message: string) => void) {
    this.done = new Promise((r) => (this.resolveDone = r));
    const speaker = voice && SARVAM_VOICES[lang].includes(voice) ? voice : config.sarvam.speakers[lang];
    this.ws = new WebSocket(`wss://api.sarvam.ai/text-to-speech/ws?model=${encodeURIComponent(config.sarvam.ttsModel)}&send_completion_event=true`, {
      headers: { "api-subscription-key": config.sarvam.key },
    });
    this.ws.on("open", () => {
      this.open = true;
      this.ws.send(
        JSON.stringify({
          type: "config",
          data: {
            language_code: LANG_CODE[lang],
            speaker,
            pace: config.sarvam.pace,
            output_audio_codec: "linear16",
            speech_sample_rate: SAMPLE_RATE,
            min_buffer_size: 30,
            max_chunk_length: 200,
          },
        }),
      );
      for (const t of this.queue.splice(0)) this.sendText(t);
      if (this.ended) this.ws.send(JSON.stringify({ type: "flush" }));
    });
    this.ws.on("message", (raw) => {
      let m: any;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (m.type === "audio" && m.data?.audio) {
        this.lastAudio = Date.now();
        onAudio(Buffer.from(m.data.audio, "base64"));
      } else if (m.type === "event" && m.data?.event_type === "final" && this.ended) {
        this.finalAfterEnd = true;
      } else if (m.type === "error") {
        onError(String(m.data?.message ?? "Speech synthesis error"));
      }
    });
    this.ws.on("unexpected-response", (_req, res) => onError(`Speech synthesis refused the connection (${res.statusCode})`));
    this.ws.on("error", (e) => onError(`Speech synthesis: ${e.message}`));
    this.ws.on("close", () => this.finish());
    // All audio is in when the completion event came after end() and nothing arrived since,
    // or when nothing has arrived for a while.
    this.timer = setInterval(() => {
      if (!this.ended) return;
      const quiet = Date.now() - this.lastAudio;
      if ((this.finalAfterEnd && quiet > 400) || quiet > 4000) this.finish();
    }, 100);
  }

  private sendText(text: string) {
    // One message holds up to 2500 characters; sentences are far shorter.
    this.ws.send(JSON.stringify({ type: "text", data: { text: text.slice(0, 2400) } }));
    this.ws.send(JSON.stringify({ type: "flush" }));
  }

  push(text: string) {
    if (!text.trim() || this.ended || this.finished) return;
    if (this.open) this.sendText(text);
    else this.queue.push(text);
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.lastAudio = Date.now();
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    clearInterval(this.timer);
    try {
      this.ws.close();
    } catch {}
    this.resolveDone();
  }

  cancel() {
    this.ended = true;
    this.finish();
    this.ws.terminate();
  }
}

/** Synthesize a short phrase to PCM in one request (for the cached "let me check" fillers). */
export async function synthesizePcm(text: string, lang: Lang): Promise<Buffer> {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": config.sarvam.key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      target_language_code: LANG_CODE[lang],
      model: config.sarvam.ttsModel,
      speaker: config.sarvam.speakers[lang],
      pace: config.sarvam.pace,
      speech_sample_rate: SAMPLE_RATE,
      output_audio_codec: "wav",
    }),
  });
  if (!res.ok) throw new Error(`Sarvam speech synthesis failed (${res.status})`);
  const { audios } = (await res.json()) as { audios: string[] };
  return Buffer.concat(audios.map((a) => pcmOfWav(Buffer.from(a, "base64"))));
}

function pcmOfWav(wav: Buffer): Buffer {
  const at = wav.indexOf("data");
  if (wav.subarray(0, 4).toString() !== "RIFF" || at < 0) return wav;
  return wav.subarray(at + 8, at + 8 + wav.readUInt32LE(at + 4));
}
