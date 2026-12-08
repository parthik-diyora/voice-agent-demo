// Live voice call: one WebSocket to <server>/api/v1/live. The app streams microphone PCM up and
// plays the reply PCM that comes down; the server listens, decides when the user has finished,
// answers from the manual and speaks the answer. Audio is 16 kHz mono 16-bit little-endian PCM.
import type { Lang, Message } from "./types.js";

export type LiveServerEvent =
  /** The call is set up; start sending audio. */
  | { type: "ready"; session: { id: string; siteName: string; docId: string | null } }
  /** The user started (true) or stopped (false) talking. */
  | { type: "speech"; active: boolean }
  /** What the user is saying, so far. */
  | { type: "partial"; text: string }
  /** The user's finished question. The answer is being prepared. */
  | { type: "user"; text: string; lang?: Lang }
  | { type: "thinking" }
  /** The reply's language. */
  | { type: "meta"; lang: Lang }
  /** The next piece of the reply's text. */
  | { type: "token"; text: string }
  /** The reply is written and saved; its audio may still be arriving. */
  | { type: "reply_done"; userMessage: Message; assistantMessage: Message; found: boolean }
  /** No more audio for this reply. */
  | { type: "audio_done" }
  /** The reply was cut off: drop any reply audio not yet played. */
  | { type: "interrupted" }
  | { type: "error"; code: string; message: string; fatal: boolean };

/** connecting -> open; reconnecting after a network drop; closed for good. */
export type LiveConnectionState = "connecting" | "open" | "reconnecting" | "closed";

export interface LiveCallOptions {
  /** Language of the conversation. Default: detected from what the user says. */
  lang?: Lang | null;
  /** A Sarvam voice id for the replies (VoiceConfig.voices). */
  voice?: string;
  /**
   * Let the user talk over a reply to stop it. Default true. Turn off where loud machinery or a phone
   * without echo cancelling makes the reply interrupt itself (the React Native hook decides this from
   * the phone); speech is then ignored while the reply plays.
   */
  bargeIn?: boolean;
  /** WebSocket implementation, for runtimes without a global one. */
  WebSocket?: typeof WebSocket;
}

export interface LiveCallHandlers {
  onEvent?: (event: LiveServerEvent) => void;
  /** Reply audio to play: 16 kHz mono 16-bit PCM. */
  onAudio?: (pcm: Uint8Array) => void;
  onConnection?: (state: LiveConnectionState, detail?: { code?: number; reason?: string }) => void;
}

const RETRY_MS = [500, 1500, 3000];

export class LiveCall {
  private ws: WebSocket | null = null;
  private ready = false;
  private ended = false;
  private retries = 0;
  private ping: ReturnType<typeof setInterval> | undefined;
  private muted = false;
  private lang: Lang | null;
  state: LiveConnectionState = "connecting";

  constructor(
    private wsUrl: string,
    private sessionId: string,
    private getToken: () => Promise<string>,
    private opts: LiveCallOptions,
    private handlers: LiveCallHandlers,
  ) {
    this.lang = opts.lang ?? null;
    void this.connect();
  }

  private setState(s: LiveConnectionState, detail?: { code?: number; reason?: string }) {
    if (this.state === s && !detail) return;
    this.state = s;
    this.handlers.onConnection?.(s, detail);
  }

  private async connect() {
    let token: string;
    try {
      token = await this.getToken();
    } catch (e: any) {
      this.handlers.onEvent?.({ type: "error", code: e?.code ?? "unauthorized", message: e?.message ?? "Please sign in again", fatal: true });
      return this.finish({ reason: "unauthorized" });
    }
    if (this.ended) return;
    const WS = this.opts.WebSocket ?? globalThis.WebSocket;
    if (!WS) throw new Error("No WebSocket implementation: pass one in LiveCallOptions.WebSocket");
    const ws = new WS(this.wsUrl);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    let fatal = false;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start", token, sessionId: this.sessionId, lang: this.lang ?? undefined, voice: this.opts.voice, bargeIn: this.opts.bargeIn }));
      if (this.muted) ws.send(JSON.stringify({ type: "mute", muted: true }));
    };
    ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== "string") {
        this.handlers.onAudio?.(new Uint8Array(e.data as ArrayBuffer));
        return;
      }
      let m: LiveServerEvent;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.type === "ready") {
        this.ready = true;
        this.retries = 0;
        this.setState("open");
      }
      if (m.type === "error" && m.fatal) fatal = true;
      if ((m as any).type === "pong") return;
      this.handlers.onEvent?.(m);
    };
    ws.onerror = () => {}; // onclose follows
    ws.onclose = (e: CloseEvent) => {
      this.ready = false;
      if (this.ws === ws) this.ws = null;
      if (this.ended) return;
      // 4xxx: the server ended the call on purpose (signed out, time limit, another device).
      const onPurpose = fatal || (e.code >= 4000 && e.code < 5000) || e.code === 1000;
      if (onPurpose || this.retries >= RETRY_MS.length) return this.finish({ code: e.code, reason: e.reason });
      this.setState("reconnecting", { code: e.code });
      setTimeout(() => !this.ended && this.connect(), RETRY_MS[this.retries++]);
    };
    clearInterval(this.ping);
    // Keeps mobile networks from dropping a quiet connection (e.g. while muted).
    this.ping = setInterval(() => this.sendJson({ type: "ping" }), 20_000);
  }

  private sendJson(obj: object) {
    if (this.ws && this.ready && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  /** Microphone audio. Dropped while the call is not connected: late audio is no use. */
  sendAudio(pcm: Uint8Array | ArrayBuffer) {
    if (this.muted || !this.ws || !this.ready || this.ws.readyState !== 1) return;
    this.ws.send(pcm instanceof Uint8Array ? (pcm.byteOffset === 0 && pcm.byteLength === pcm.buffer.byteLength ? pcm.buffer : pcm.slice().buffer) : pcm);
  }

  /** A typed question, answered like a spoken one. */
  sendText(text: string) {
    this.sendJson({ type: "text", text });
  }

  /** Stop the current reply. */
  interrupt() {
    this.sendJson({ type: "interrupt" });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.sendJson({ type: "mute", muted });
  }

  /** null: detect the language from speech. */
  setLang(lang: Lang | null) {
    this.lang = lang;
    this.sendJson({ type: "config", lang });
  }

  /** Hang up. */
  close() {
    this.finish({ code: 1000 });
  }

  private finish(detail: { code?: number; reason?: string }) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.ping);
    try {
      this.ws?.close(1000);
    } catch {}
    this.ws = null;
    this.setState("closed", detail);
  }
}
