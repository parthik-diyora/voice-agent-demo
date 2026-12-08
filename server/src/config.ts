import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// OpenRouter (one key for chat, embeddings and speech-to-text) takes priority over a direct OpenAI key.
const openrouterKey = process.env.OPENROUTER_API_KEY || "";
const useOpenRouter = Boolean(openrouterKey);
/** OpenRouter model ids are "provider/model"; add the "openai/" prefix if it was left off. */
const model = (name: string) => (useOpenRouter && !name.includes("/") ? `openai/${name}` : name);

/** A folder from the environment (absolute, or relative to server/), else the default inside server/. */
const dir = (env: string | undefined, fallback: string) => path.resolve(root, env?.trim() || fallback);

export const config = {
  port: Number(process.env.PORT || 4600),
  /** Interface to listen on. Behind nginx set HOST=127.0.0.1 so the port is not reachable from outside. */
  host: process.env.HOST?.trim() || "",
  isProd: process.env.NODE_ENV === "production",
  /** "user:password". When set, the whole site (pages and API) asks for this login. */
  basicAuth: process.env.BASIC_AUTH?.trim() || "",
  /** Comma separated origins allowed to call the API from another site. Empty = same origin only in production. */
  corsOrigins: (process.env.CORS_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean),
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
  /** Mobile SDK API (/api/v1). Login is turned off while accessCode is empty. */
  sdk: {
    /** Shared code users enter on the login screen, together with their name. */
    accessCode: process.env.SDK_ACCESS_CODE?.trim() || "",
    /** Signs access tokens. Empty = a random one per start (apps then just refresh their token). */
    jwtSecret: process.env.JWT_SECRET?.trim() || "",
    accessTtlSec: Number(process.env.ACCESS_TOKEN_TTL_SEC || 15 * 60),
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  },
  /** Live voice calls from the app (/api/v1/live). Needs SARVAM_API_KEY. */
  live: {
    /** Pause that ends the user's turn. Shorter answers sooner but may cut slow speakers off. */
    endSilenceMs: Math.min(Math.max(Number(process.env.LIVE_END_SILENCE_MS || 600), 200), 3000),
    /** Say "Okay, let me check the manual" while the answer is being looked up. Off by default: the screen shows "Checking the manual…". */
    filler: process.env.LIVE_FILLER === "on",
    /** A call is ended after this long. */
    maxMinutes: Number(process.env.LIVE_MAX_MINUTES || 30),
  },
  uploadDir: dir(process.env.UPLOAD_DIR, "uploads"),
  dataDir: dir(process.env.DATA_DIR, "data"),
};

export function missingKeys(): string[] {
  const m: string[] = [];
  if (!config.openaiKey) m.push("OPENROUTER_API_KEY or OPENAI_API_KEY");
  if (!config.pineconeKey) m.push("PINECONE_API_KEY");
  if ((config.voiceStt === "sarvam" || config.voiceTts === "sarvam") && !config.sarvam.key) m.push("SARVAM_API_KEY");
  return m;
}
