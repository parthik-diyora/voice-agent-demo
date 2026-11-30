import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// OpenRouter (one key for chat, embeddings and speech-to-text) takes priority over a direct OpenAI key.
const openrouterKey = process.env.OPENROUTER_API_KEY || "";
const useOpenRouter = Boolean(openrouterKey);
/** OpenRouter model ids are "provider/model"; add the "openai/" prefix if it was left off. */
const model = (name: string) => (useOpenRouter && !name.includes("/") ? `openai/${name}` : name);

export const config = {
  port: Number(process.env.PORT || 4600),
  provider: useOpenRouter ? "openrouter" : "openai",
  /** Key and base URL for every OpenAI-compatible call (chat, embeddings, STT). */
  openaiKey: openrouterKey || process.env.OPENAI_API_KEY || "",
  openaiBaseURL: useOpenRouter ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1",
  chatModel: model(process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini"),
  embeddingModel: model(process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small"),
  embeddingDim: Number(process.env.OPENAI_EMBEDDING_DIM || 1536),
  pineconeKey: process.env.PINECONE_API_KEY || "",
  pineconeIndex: process.env.PINECONE_INDEX || "ec160a-manual",
  pineconeCloud: (process.env.PINECONE_CLOUD || "aws") as "aws" | "gcp" | "azure",
  pineconeRegion: process.env.PINECONE_REGION || "us-east-1",
  // Speech-to-text: "openai" auto-detects EN/HI/GU. Text-to-speech: "browser".
  voiceStt: process.env.VOICE_STT || "openai",
  voiceTts: process.env.VOICE_TTS || "browser",
  sttModel: model(process.env.OPENAI_STT_MODEL || "gpt-4o-mini-transcribe"),
  // Sarvam AI (VOICE_STT=sarvam / VOICE_TTS=sarvam)
  sarvam: {
    key: process.env.SARVAM_API_KEY || "",
    sttModel: process.env.SARVAM_STT_MODEL || "saaras:v3",
    sttMode: process.env.SARVAM_STT_MODE ?? "codemix",
    ttsModel: process.env.SARVAM_TTS_MODEL || "bulbul:v4-flash",
    pace: Number(process.env.SARVAM_PACE || 1),
    speakers: {
      en: process.env.SARVAM_SPEAKER_EN || "simran_en_conversation",
      hi: process.env.SARVAM_SPEAKER_HI || "ritu_hi_conversation",
      gu: process.env.SARVAM_SPEAKER_GU || "pooja_gu_conversational",
    },
  },
  uploadDir: path.join(root, "uploads"),
  dataDir: path.join(root, "data"),
};

export function missingKeys(): string[] {
  const m: string[] = [];
  if (!config.openaiKey) m.push("OPENROUTER_API_KEY or OPENAI_API_KEY");
  if (!config.pineconeKey) m.push("PINECONE_API_KEY");
  if ((config.voiceStt === "sarvam" || config.voiceTts === "sarvam") && !config.sarvam.key) m.push("SARVAM_API_KEY");
  return m;
}
