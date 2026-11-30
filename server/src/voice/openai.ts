// OpenAI speech-to-text with automatic language detection (English / Hindi / Gujarati).
// Temporary provider until the free voice model is plugged in.
import { config } from "../config.js";
import { detectScriptLang } from "../services/language.js";
import type { VoiceProvider } from "./types.js";

export const openaiSttProvider: VoiceProvider = {
  name: "openai",
  async transcribe(audio, mimeType) {
    const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "audio/webm" }), `speech.${ext}`);
    form.append("model", config.sttModel);
    // Bias toward the 3 supported languages and keep technical terms in Latin script.
    form.append(
      "prompt",
      "Elevator controller manual question in English, Hindi (Devanagari) or Gujarati (Gujarati script). Terms like EC160A, encoder, autotuning, fault code, parameter stay in English.",
    );
    // Same request shape works for OpenAI and OpenRouter (multipart form).
    const res = await fetch(`${config.openaiBaseURL}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.openaiKey}` },
      body: form,
    });
    if (!res.ok) throw new Error(`Transcription (${config.provider}) failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const { text } = (await res.json()) as { text: string };
    return { text: text.trim(), lang: detectScriptLang(text) ?? "en" };
  },
};
