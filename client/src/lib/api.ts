import type {
  ChatMessage,
  Conversation,
  ConversationSummary,
  DocumentRecord,
  Health,
  Lang,
  Stats,
  VoiceConfig,
} from "./types";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export type ChatResult = { conversationId: string; userMessage: ChatMessage; assistantMessage: ChatMessage; found: boolean };

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  health: () => req<Health>("/api/health"),
  stats: () => req<Stats>("/api/stats"),
  documents: () => req<DocumentRecord[]>("/api/documents"),
  renameCompany: (id: string, company: string) =>
    req<DocumentRecord>(`/api/documents/${id}`, { ...json({ company }), method: "PATCH" }),
  setCategory: (id: string, category: string) =>
    req<DocumentRecord>(`/api/documents/${id}`, { ...json({ category }), method: "PATCH" }),
  deleteDocument: (id: string) => req<{ ok: true }>(`/api/documents/${id}`, { method: "DELETE" }),
  documentFileUrl: (id: string, page?: number) => `/api/documents/${id}/file${page ? `#page=${page}` : ""}`,

  /** Upload with progress callback (fetch has no upload progress, so XHR). */
  upload(file: File, company: string, onProgress: (pct: number) => void): Promise<DocumentRecord> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("company", company);
      form.append("file", file);
      xhr.open("POST", "/api/documents");
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () => {
        let body: any = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* ignore */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(new Error(body.error || `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error("Network error during upload. Is the server running?"));
      xhr.send(form);
    });
  },

  chat: (message: string, conversationId?: string, docId?: string) =>
    req<{ conversationId: string; userMessage: ChatMessage; assistantMessage: ChatMessage; found: boolean }>(
      "/api/chat",
      json({ message, conversationId, docId }),
    ),

  /** Streams the answer: calls onToken as text arrives, resolves with the final saved messages. */
  async chatStream(
    message: string,
    conversationId: string | undefined,
    /** The manual (company) to answer from. */
    docId: string | undefined,
    /** Answer language chosen in the UI; undefined = auto-detect. */
    lang: Lang | undefined,
    on: { token: (text: string) => void; lang?: (lang: Lang) => void },
    signal?: AbortSignal,
  ): Promise<ChatResult> {
    const res = await fetch("/api/chat/stream", { ...json({ message, conversationId, docId, lang }), signal });
    if (!res.ok || !res.body) {
      let msg = `${res.status} ${res.statusText}`;
      try {
        msg = (await res.json()).error || msg;
      } catch {
        /* not json */
      }
      throw new Error(msg);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.type === "token") on.token(ev.text);
        else if (ev.type === "meta") on.lang?.(ev.lang);
        else if (ev.type === "error") throw new Error(ev.error || "Failed to answer");
        else if (ev.type === "done") return ev as ChatResult;
      }
    }
    throw new Error("Connection closed before the answer finished.");
  },

  conversations: () => req<ConversationSummary[]>("/api/conversations"),
  conversation: (id: string) => req<Conversation>(`/api/conversations/${id}`),
  deleteConversation: (id: string) => req<{ ok: true }>(`/api/conversations/${id}`, { method: "DELETE" }),

  voiceConfig: () => req<VoiceConfig>("/api/voice/config"),
  async stt(audio: Blob, lang?: Lang): Promise<{ text: string; lang?: string }> {
    const form = new FormData();
    const ext = audio.type.includes("mp4") ? "mp4" : audio.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", audio, `speech.${ext}`);
    if (lang) form.append("lang", lang); // chosen in the UI; omitted = auto-detect
    return req("/api/voice/stt", { method: "POST", body: form });
  },
  async tts(text: string, lang: string, voice?: string): Promise<Blob> {
    const res = await fetch("/api/voice/tts", json({ text, lang, voice }));
    if (!res.ok) throw new Error(`TTS failed (${res.status})`);
    return res.blob();
  },
};
