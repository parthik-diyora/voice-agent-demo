import { TokenManager, type AuthListener, type AuthState } from "./auth.js";
import { LiveCall, type LiveCallHandlers, type LiveCallOptions } from "./live.js";
import { DocVoiceError, errorFromBody } from "./errors.js";
import { memoryStorage, type TokenStorage } from "./storage.js";
import { streamLines, type FetchLike, type StreamTransport } from "./stream.js";
import type {
  AudioInput, AuthSession, ChatResult, Lang, Manual, Message, OpenedSite, ResolveResult, Session, SiteListItem,
  Transcription, User, VoiceConfig,
} from "./types.js";

export interface DocVoiceConfig {
  /** Where the backend runs, e.g. "https://docvoice.example.com". */
  baseUrl: string;
  /** Path of the SDK API on that server. Default "/api/v1". */
  apiPath?: string;
  /** Keeps the sign-in between app starts. Default: memory only. Use secure storage in apps. */
  storage?: TokenStorage;
  /** Storage key. Change it to keep two clients apart. Default "docvoice.auth". */
  storageKey?: string;
  /** fetch to use. In Expo pass `fetch` from "expo/fetch" so answers stream through it. */
  fetch?: FetchLike;
  /** How streamed answers are read. "auto": XMLHttpRequest if it exists and no fetch was given. */
  streamTransport?: StreamTransport;
  /** Timeout for ordinary requests. Default 30 s. */
  timeoutMs?: number;
  /** A streamed answer fails if nothing arrives for this long. Default 90 s. */
  streamIdleTimeoutMs?: number;
}

export interface LoginInput {
  accessCode: string;
  name: string;
  phone?: string;
  /** Any stable id of this install, so the server can tell devices apart. */
  deviceId?: string;
}

export interface StreamCallbacks {
  /** The answer's language, known before the first token. */
  onLang?: (lang: Lang) => void;
  /** Each new piece of the answer, and the whole answer so far. */
  onToken?: (text: string, answerSoFar: string) => void;
  signal?: AbortSignal;
}

export interface ChatInput {
  /** Answer in this language. Default: the user's preferred language, else the question's. */
  lang?: Lang;
  /** Answer from this manual, and keep it for the session. */
  docId?: string;
}

type RequestOptions = { body?: unknown; query?: Record<string, string | number | undefined>; auth?: boolean; signal?: AbortSignal };

export type DocVoiceClient = ReturnType<typeof createDocVoiceClient>;

export function createDocVoiceClient(config: DocVoiceConfig) {
  if (!config?.baseUrl) throw new Error("createDocVoiceClient: baseUrl is required");
  const api = config.baseUrl.replace(/\/+$/, "") + (config.apiPath ?? "/api/v1");
  const doFetch: FetchLike = config.fetch ?? ((...a) => (globalThis.fetch as FetchLike)(...a));
  const timeoutMs = config.timeoutMs ?? 30_000;

  const url = (path: string, query?: RequestOptions["query"]) => {
    const q = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== "");
    return api + path + (q.length ? "?" + q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&") : "");
  };

  /** One HTTP call, with timeout and cancellation; errors become DocVoiceError. */
  async function send(method: string, path: string, opts: RequestOptions, token?: string): Promise<any> {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (opts.signal?.aborted) throw new DocVoiceError("Request was cancelled", 0, "aborted");
    opts.signal?.addEventListener("abort", onAbort);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const res = await doFetch(url(path, opts.query), {
        method,
        headers,
        body: opts.body === undefined ? undefined : isForm ? opts.body : JSON.stringify(opts.body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw errorFromBody(res.status, await res.text());
      const type = res.headers.get("content-type") || "";
      if (type.includes("application/json")) return await res.json();
      return res;
    } catch (e: any) {
      if (e instanceof DocVoiceError) throw e;
      if (timedOut) throw new DocVoiceError("The server took too long to answer", 0, "timeout");
      if (opts.signal?.aborted) throw new DocVoiceError("Request was cancelled", 0, "aborted");
      throw new DocVoiceError(e?.message || "Could not reach the server", 0, "network");
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
    }
  }

  const tokens = new TokenManager(config.storage ?? memoryStorage(), config.storageKey ?? "docvoice.auth", (refreshToken) =>
    send("POST", "/auth/refresh", { body: { refreshToken } }),
  );

  /** A signed-in call: on 401 the token is refreshed once and the call repeated. */
  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    if (opts.auth === false) return send(method, path, opts);
    try {
      return await send(method, path, opts, await tokens.accessToken());
    } catch (e) {
      if (!(e instanceof DocVoiceError) || e.status !== 401 || e.code === "signed_out") throw e;
      const fresh = await tokens.refresh();
      return send(method, path, opts, fresh.accessToken);
    }
  }

  /**
   * Upload a form (a recording). In React Native this goes through XMLHttpRequest: it accepts
   * { uri, name, type } file parts, which Expo's fetch does not.
   */
  async function upload<T>(path: string, form: FormData): Promise<T> {
    if (typeof XMLHttpRequest === "undefined" || config.fetch) return request<T>("POST", path, { body: form });
    const attempt = (token: string) =>
      new Promise<T>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url(path));
        xhr.setRequestHeader("Accept", "application/json");
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.timeout = Math.max(timeoutMs, 60_000);
        xhr.onload = () => {
          if (xhr.status < 200 || xhr.status >= 300) return reject(errorFromBody(xhr.status, xhr.responseText ?? ""));
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new DocVoiceError("The server sent an unreadable answer", xhr.status, "bad_response"));
          }
        };
        xhr.onerror = () => reject(new DocVoiceError("Could not reach the server", 0, "network"));
        xhr.ontimeout = () => reject(new DocVoiceError("The server took too long to answer", 0, "timeout"));
        xhr.send(form);
      });
    try {
      return await attempt(await tokens.accessToken());
    } catch (e) {
      if (!(e instanceof DocVoiceError) || e.status !== 401) throw e;
      return attempt((await tokens.refresh()).accessToken);
    }
  }

  /** POST a chat message and read the NDJSON answer stream. */
  async function streamChat(sessionId: string, message: string, input: ChatInput, cb: StreamCallbacks, retried = false): Promise<ChatResult> {
    const token = await tokens.accessToken();
    let answer = "";
    let result: ChatResult | undefined;
    let failure: DocVoiceError | undefined;
    try {
      await streamLines(
        {
          url: url(`/sessions/${encodeURIComponent(sessionId)}/chat/stream`),
          headers: { "Content-Type": "application/json", Accept: "application/x-ndjson", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ message, lang: input.lang, docId: input.docId }),
          signal: cb.signal,
          onLine: (line) => {
            let ev: any;
            try {
              ev = JSON.parse(line);
            } catch {
              return; // not a JSON line (a proxy's keep-alive, say): skip it
            }
            if (ev.type === "meta" && ev.lang) cb.onLang?.(ev.lang);
            else if (ev.type === "token" && typeof ev.text === "string") {
              answer += ev.text;
              cb.onToken?.(ev.text, answer);
            } else if (ev.type === "done") {
              const { type: _t, ...rest } = ev;
              result = rest as ChatResult;
            } else if (ev.type === "error") failure = new DocVoiceError(ev.error || "Failed to answer", 500, "answer_failed");
          },
        },
        { transport: config.streamTransport ?? "auto", fetch: config.fetch, idleTimeoutMs: config.streamIdleTimeoutMs ?? 90_000 },
      );
    } catch (e) {
      if (!retried && e instanceof DocVoiceError && e.status === 401) {
        await tokens.refresh();
        return streamChat(sessionId, message, input, cb, true);
      }
      throw e;
    }
    if (failure) throw failure;
    if (!result) throw new DocVoiceError("The answer was cut off. Please ask again.", 0, "incomplete_stream");
    return result;
  }

  return {
    // ---------- sign-in ----------
    auth: {
      /** Load the saved sign-in. Call once at app start; returns the user, or null when signed out. */
      async restore(): Promise<User | null> {
        await tokens.load();
        return tokens.user;
      },
      async login(input: LoginInput): Promise<User> {
        const session: AuthSession = await send("POST", "/auth/login", { body: input });
        await tokens.set(session);
        return session.user;
      },
      /** Sign out here and invalidate the refresh token on the server (best effort when offline). */
      async logout(): Promise<void> {
        await tokens.load();
        const refreshToken = tokens.refreshToken;
        await tokens.clear();
        if (refreshToken) await send("POST", "/auth/logout", { body: { refreshToken } }).catch(() => {});
      },
      get user(): User | null {
        return tokens.user;
      },
      get state(): AuthState {
        return tokens.state;
      },
      /** Called on sign-in, sign-out (including a rejected refresh) and profile changes. Returns an unsubscribe function. */
      onChange(listener: AuthListener): () => void {
        return tokens.onChange(listener);
      },
      /** A valid access token, for calls the SDK does not wrap. */
      accessToken: () => tokens.accessToken(),
    },

    // ---------- the signed-in user ----------
    me: {
      get: () => request<User>("GET", "/me"),
      async update(patch: { preferredLang?: Lang | null }): Promise<User> {
        const user = await request<User>("PATCH", "/me", { body: patch });
        await tokens.setUser(user);
        return user;
      },
    },

    // ---------- manuals ----------
    manuals: {
      list: () => request<Manual[]>("GET", "/manuals"),
      /**
       * A source PDF for a viewer (e.g. react-native-pdf: `source={{ uri, headers }}`).
       * The headers carry a short-lived token, so ask again when opening it later.
       */
      async file(docId: string, page?: number): Promise<{ uri: string; headers: Record<string, string> }> {
        return {
          uri: url(`/documents/${encodeURIComponent(docId)}/file`) + (page ? `#page=${page}` : ""),
          headers: { Authorization: `Bearer ${await tokens.accessToken()}` },
        };
      },
    },

    // ---------- sites ----------
    sites: {
      /** For the site picker: the user's own sites first (most recent), then other matches for q. */
      search: (q = "", signal?: AbortSignal) => request<SiteListItem[]>("GET", "/sites", { query: { q }, signal }),
      /**
       * What to call when the user enters a site name. Either a session is opened (the earlier
       * one at this site, or a new one) or, for a near match, suggestions come back to confirm.
       */
      resolve: (name: string) => request<ResolveResult>("POST", "/sites/resolve", { body: { name } }),
      /** The user picked a suggested site. Their spelling is remembered for next time. */
      confirm: (siteId: string, typedName?: string) =>
        request<OpenedSite>("POST", "/sites/resolve", { body: { siteId, name: typedName } }),
      /** The user said none of the suggestions is right: create the site as typed. */
      createNew: (name: string) => request<OpenedSite>("POST", "/sites/resolve", { body: { name, createNew: true } }),
    },

    // ---------- sessions ----------
    sessions: {
      list: () => request<Session[]>("GET", "/sessions"),
      get: (id: string) => request<{ session: Session; messages: Message[] }>("GET", `/sessions/${encodeURIComponent(id)}`),
      /** Choose the manual this session is answered from. */
      setManual: (id: string, docId: string | null) => request<Session>("PATCH", `/sessions/${encodeURIComponent(id)}`, { body: { docId } }),
      /** Older messages, oldest first: pass the seq of the oldest message you have. */
      messages: (id: string, opts: { before?: number; limit?: number } = {}) =>
        request<Message[]>("GET", `/sessions/${encodeURIComponent(id)}/messages`, { query: opts }),
    },

    // ---------- chat ----------
    chat: {
      /** Ask and wait for the whole answer. */
      send: (sessionId: string, message: string, input: ChatInput = {}) =>
        request<ChatResult>("POST", `/sessions/${encodeURIComponent(sessionId)}/chat`, { body: { message, ...input } }),
      /** Ask and receive the answer as it is written. Resolves with the saved messages. */
      stream: (sessionId: string, message: string, opts: ChatInput & StreamCallbacks = {}) => {
        const { onLang, onToken, signal, ...input } = opts;
        return streamChat(sessionId, message, input, { onLang, onToken, signal });
      },
    },

    // ---------- voice ----------
    voice: {
      config: () => request<VoiceConfig>("GET", "/voice/config"),
      /** Speech to text. In React Native pass { uri, name, type } of the recording. */
      transcribe(audio: AudioInput, lang?: Lang): Promise<Transcription> {
        const form = new FormData();
        if (typeof Blob !== "undefined" && audio instanceof Blob) form.append("audio", audio, "speech");
        else form.append("audio", audio as any);
        if (lang) form.append("lang", lang);
        return upload<Transcription>("/voice/stt", form);
      },
      /** Text to speech, when the server provides it (VoiceConfig.serverTts). */
      async synthesize(text: string, lang: Lang, voice?: string): Promise<{ data: ArrayBuffer; mimeType: string }> {
        const res = await request<any>("POST", "/voice/tts", { body: { text, lang, voice } });
        return { data: await res.arrayBuffer(), mimeType: res.headers.get("content-type") || "audio/mpeg" };
      },
    },

    // ---------- live voice call ----------
    live: {
      /** WebSocket address of live calls on this server. */
      url: api.replace(/^http/i, "ws") + "/live",
      /**
       * Start a hands-free voice call in a session (needs VoiceConfig.live). Send microphone
       * PCM with sendAudio(); play what arrives in handlers.onAudio; close() hangs up.
       */
      connect(sessionId: string, handlers: LiveCallHandlers, opts: LiveCallOptions = {}): LiveCall {
        return new LiveCall(api.replace(/^http/i, "ws") + "/live", sessionId, () => tokens.accessToken(), opts, handlers);
      },
    },
  };
}
