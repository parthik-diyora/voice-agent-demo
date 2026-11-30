// Sarvam AI voice: Indian-language speech built for Hindi / Gujarati / Indian English.
//   STT: Saaras (auto-detects the spoken language)          POST /speech-to-text
//   TTS: Bulbul v4-flash with native conversational voices  POST /text-to-speech
// Docs: https://docs.sarvam.ai
import { config } from "../config.js";
import { detectScriptLang } from "../services/language.js";
import type { Lang } from "../store.js";
import type { VoiceProvider } from "./types.js";
import { SARVAM_VOICES, voiceLabel } from "./sarvamVoices.js";

const BASE = "https://api.sarvam.ai";
const LANG_CODE: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };

function fromLangCode(code: string | undefined): Lang | undefined {
  if (!code) return undefined;
  if (code.startsWith("gu")) return "gu";
  if (code.startsWith("hi")) return "hi";
  if (code.startsWith("en")) return "en";
  return undefined;
}

async function sarvamError(res: Response, what: string): Promise<Error> {
  const body = await res.text();
  let msg = body.slice(0, 300);
  try {
    msg = JSON.parse(body)?.error?.message ?? msg;
  } catch {}
  return new Error(`Sarvam ${what} failed (${res.status}): ${msg}`);
}

export const sarvamProvider: VoiceProvider = {
  name: "sarvam",
  voices: {
    en: SARVAM_VOICES.en.map((id) => ({ id, label: voiceLabel(id) })),
    hi: SARVAM_VOICES.hi.map((id) => ({ id, label: voiceLabel(id) })),
    gu: SARVAM_VOICES.gu.map((id) => ({ id, label: voiceLabel(id) })),
  },
  defaultVoices: config.sarvam.speakers,

  async transcribe(audio, mimeType, lang) {
    const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
    const type = (mimeType || "audio/webm").split(";")[0];
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(audio)], { type }), `speech.${ext}`);
    form.append("model", config.sarvam.sttModel);
    form.append("language_code", lang ? LANG_CODE[lang] : "unknown"); // "unknown" = auto-detect
    // codemix keeps English terms/codes in Latin script ("E30", "EC160A") so exact-match retrieval works.
    if (config.sarvam.sttMode) form.append("mode", config.sarvam.sttMode);
    const res = await fetch(`${BASE}/speech-to-text`, {
      method: "POST",
      headers: { "api-subscription-key": config.sarvam.key },
      body: form,
    });
    if (!res.ok) throw await sarvamError(res, "transcription");
    const { transcript, language_code } = (await res.json()) as { transcript: string; language_code?: string };
    const text = (transcript ?? "").trim();
    // Prefer the script actually written (Gujarati/Devanagari), then Sarvam's detected language.
    return { text, lang: detectScriptLang(text) ?? fromLangCode(language_code) ?? "en" };
  },

  async synthesize(text, lang, voice) {
    // Only accept a voice from this language's list; otherwise use the default from .env.
    const speaker = voice && SARVAM_VOICES[lang].includes(voice) ? voice : config.sarvam.speakers[lang];
    const res = await fetch(`${BASE}/text-to-speech`, {
      method: "POST",
      headers: { "api-subscription-key": config.sarvam.key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        target_language_code: LANG_CODE[lang],
        model: config.sarvam.ttsModel,
        speaker,
        pace: config.sarvam.pace,
        output_audio_codec: "mp3",
      }),
    });
    if (!res.ok) throw await sarvamError(res, "speech synthesis");
    const { audios } = (await res.json()) as { audios: string[] };
    const audio = Buffer.concat(audios.map((a) => Buffer.from(a, "base64")));
    return { audio, mimeType: "audio/mpeg" };
  },
};
