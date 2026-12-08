// Shapes returned by the DocVoice API (/api/v1). Kept in step with server/src/routes/v1.ts.

export type Lang = "en" | "hi" | "gu";

export interface User {
  id: string;
  name: string;
  phone: string | null;
  preferredLang: Lang | null;
  createdAt: string;
  lastLoginAt: string;
}

/** What sign-in and token refresh return; also what is kept in TokenStorage. */
export interface AuthSession {
  user: User;
  accessToken: string;
  /** Epoch milliseconds. */
  accessTokenExpiresAt: number;
  refreshToken: string;
  /** Epoch milliseconds. */
  refreshTokenExpiresAt: number;
}

export interface Manual {
  /** Pass as docId to choose this manual for a session. */
  id: string;
  name: string;
  company: string;
  manufacturer?: string;
  manuals: number;
  drawings: number;
  pages: number;
}

export interface Site {
  id: string;
  name: string;
  /** The manual new sessions at this site start with. */
  docId: string | null;
  createdAt: string;
}

export interface SiteListItem extends Site {
  /** The user has a session here. */
  visited: boolean;
  lastActiveAt: string | null;
}

export interface SiteCandidate extends Site {
  /** 0..1, how close the typed name is. */
  score: number;
  /** The user's own session at this site, if they have been there before. */
  session?: { id: string; lastActiveAt: string; messageCount: number };
}

export interface Session {
  id: string;
  siteId: string;
  siteName: string;
  docId: string | null;
  summary: string;
  createdAt: string;
  lastActiveAt: string;
  messageCount: number;
  lastMessage: string;
}

export interface ChatSource {
  docId: string;
  docName: string;
  page: number;
  snippet: string;
  score: number;
  /** A page of a wiring drawing (cited as [d. N]) rather than of the manual ([p. N]). */
  drawing?: boolean;
}

export interface Message {
  id: string;
  /** Position in the session, 1-based. Pass as `before` to load older messages. */
  seq: number;
  role: "user" | "assistant";
  content: string;
  lang: Lang;
  sources?: ChatSource[];
  createdAt: string;
}

/** A session was opened: the user's earlier session at this site, or a new one. */
export interface OpenedSite {
  /** exact: the name matched a known site · new: a site was created · confirmed: the user picked a suggestion */
  match: "exact" | "new" | "confirmed";
  site: Site;
  session: Session;
  /** The session already had messages, so this continues an earlier conversation. */
  resumed: boolean;
  /** The latest messages, oldest first. */
  messages: Message[];
}

/** The name was close to one or more known sites: ask the user which one they meant. */
export interface SiteSuggestions {
  match: "suggest";
  candidates: SiteCandidate[];
}

export type ResolveResult = OpenedSite | SiteSuggestions;

export interface ChatResult {
  sessionId: string;
  userMessage: Message;
  assistantMessage: Message;
  /** False when the manual did not contain the answer. */
  found: boolean;
}

export interface VoiceConfig {
  stt: string;
  tts: string;
  /** The server can transcribe audio (POST /voice/stt). */
  serverStt: boolean;
  /** The server can speak text (POST /voice/tts). */
  serverTts: boolean;
  voices?: Record<Lang, { id: string; label: string }[]>;
  defaultVoices?: Record<Lang, string>;
  /** The server takes live voice calls (client.live.connect). */
  live?: boolean;
}

export interface Transcription {
  text: string;
  lang?: Lang;
}

/** A recorded audio file: a Blob in browsers, a file reference in React Native. */
export type AudioInput = Blob | { uri: string; name: string; type: string };
