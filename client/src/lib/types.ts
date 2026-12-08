export type Lang = "en" | "hi" | "gu";

export type DocStatus = "uploaded" | "extracting" | "chunking" | "embedding" | "indexing" | "ready" | "failed";

export interface DocumentRecord {
  id: string;
  name: string;
  /** Company / product this manual belongs to. */
  company: string;
  manufacturer?: string;
  size: number;
  pages: number;
  chunks: number;
  status: DocStatus;
  progress: number;
  error?: string;
  uploadedAt: string;
  readyAt?: string;
  /** Main category (product family, e.g. "VEGA"); its manuals and drawings are answered together. */
  category?: string;
  /** A panel drawing (wiring diagram), not a manual. */
  drawing?: boolean;
  /** Answered together with that category's main manual (document id, "*" = every manual); never offered as a choice of its own. */
  attachedTo?: string;
}

export interface ChatSource {
  docId: string;
  docName: string;
  page: number;
  snippet: string;
  score: number;
  /** Page of a wiring drawing attached to the manual (cited as [d. N]). */
  drawing?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  lang: Lang;
  sources?: ChatSource[];
  createdAt: string;
  pending?: boolean;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  /** The manual this conversation is answered from. */
  docId?: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  docId?: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: string;
  languages: Lang[];
}

export interface Stats {
  totalDocuments: number;
  readyDocuments: number;
  processingDocuments: number;
  failedDocuments: number;
  indexedPages: number;
  knowledgeChunks: number;
  conversations: number;
  questionsAsked: number;
}

export interface Health {
  ok: boolean;
  missingKeys: string[];
  pinecone: "ok" | "error" | "not_configured";
  pineconeError?: string;
  pineconeIndex: string;
  chatModel: string;
  embeddingModel: string;
  voiceStt: string;
  voiceTts: string;
}

export interface VoiceConfig {
  stt: string;
  tts: string;
  serverStt: boolean;
  serverTts: boolean;
  /** Server TTS voices the user can pick from, per language. */
  voices?: Record<Lang, { id: string; label: string }[]>;
  defaultVoices?: Record<Lang, string>;
}
