// Live voice calls for the app: ws(s)://<server>/api/v1/live
//
// The phone streams microphone audio up and plays the reply audio that comes down; the server
// runs the conversation: Sarvam streaming speech-to-text (which notices when the user stops
// talking) -> the manual RAG, streamed -> Sarvam streaming text-to-speech, a sentence at a time.
// The user can talk over the reply: it stops and the new question is answered.
//
// Protocol (one WebSocket):
//   binary frames, both ways: 16 kHz mono 16-bit little-endian PCM
//   client -> server JSON:
//     {type:"start", token, sessionId, lang?, voice?, bargeIn?}  first message, within 10 s
//        bargeIn false: speech heard while the reply plays (and ~2.5 s after) is ignored: phones without
//        echo cancelling, emulators, loud sites. The app sends false when the phone has no echo canceller.
//     {type:"text", text}       a typed question, answered like a spoken one
//     {type:"interrupt"}        stop the reply now (the user tapped)
//     {type:"mute", muted}      microphone muted / unmuted
//     {type:"config", lang?}    language changed mid-call (null = detect)
//     {type:"ping"}
//   server -> client JSON:
//     ready {session} · speech {active} · partial {text} · user {text, lang}
//     thinking · meta {lang} · token {text} · reply_done {userMessage, assistantMessage, found}
//     audio_done (no more audio for this reply) · interrupted (drop queued audio now)
//     error {code, message, fatal} · pong
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket, type RawData } from "ws";
import { config, missingKeys } from "../config.js";
import { documents, type ChatMessage, type Lang } from "../store.js";
import { verifyAccessToken } from "../auth/tokens.js";
import { appendMessages, getSession, listMessages, touchSession, type Session } from "../services/sites.js";
import { answerQuestion } from "../services/rag.js";
import { warmConnections } from "../services/vector.js";
import { detectScriptLang } from "../services/language.js";
import { SAMPLE_RATE, SttStream, TtsStream, synthesizePcm } from "./sarvamStream.js";
import { completeSentenceEnd, firstClauseEnd, isBargeIn, isEcho, isSmallTalk, speakableText } from "./speech.js";

/** The phone may still be playing this long after our estimate (network, its playback buffer). */
const PLAYBACK_SLACK_MS = 600;
/** Speech recognition finishes a sentence up to ~1.5 s after it was heard: echo can arrive this late. */
const ECHO_TAIL_MS = 2500;
/**
 * Text that matches what the agent said is its echo for longer: a long answer can come back as one
 * transcript well after playback (matching the agent's own words is specific, so this is safe).
 */
const ECHO_MATCH_MS = 8000;

export const LIVE_PATH = "/api/v1/live";
const LANGS = ["en", "hi", "gu"] as const;
const asLang = (v: unknown): Lang | undefined => (LANGS.includes(v as Lang) ? (v as Lang) : undefined);

/** Whether live calls can work on this server. */
export const liveAvailable = () => !!config.sarvam.key && !!config.sdk.accessCode;

// ---------- "Okay, let me check the manual", synthesized once per language ----------

const FILLER_TEXT: Record<Lang, string> = {
  en: "Okay, let me check the manual.",
  hi: "ठीक है, मैनुअल में देखते हैं।",
  gu: "ઠીક છે, મેન્યુઅલમાં જોઈએ.",
};
const fillers = new Map<Lang, Promise<Buffer | null>>();
function filler(lang: Lang): Promise<Buffer | null> {
  let p = fillers.get(lang);
  if (!p) {
    p = synthesizePcm(FILLER_TEXT[lang], lang).catch((e) => {
      console.warn("[live] filler:", e.message);
      fillers.delete(lang); // try again next time
      return null;
    });
    fillers.set(lang, p);
  }
  return p;
}

// ---------- one call ----------

/** The reply being worked on. Cancelled when the user talks over it. */
interface Reply {
  id: number;
  text: string;
  lang?: Lang;
  abort: AbortController;
  tts?: TtsStream;
  /** Some of the answer was already written (and so maybe heard). */
  started: boolean;
}

const calls = new Map<string, LiveCall>(); // userId -> call: one live call per user

class LiveCall {
  private stt?: SttStream;
  private reply?: Reply;
  private replies = 0;
  private muted = false;
  private lang?: Lang;
  private voice?: string;
  private bargeIn: boolean;
  /** Words of a question that was cut off by more speech before any answer was given. */
  private carry = "";
  private lastInput = Date.now();
  private timers: NodeJS.Timeout[] = [];
  private closed = false;
  /** When the phone will have played all the reply audio sent so far (estimate, ms epoch). */
  private playingUntil = 0;
  /** Until when heard speech may still be the agent's own voice (kept when a reply is cut off). */
  private echoUntil = 0;
  /** What the agent is saying now (filler + answer text sent to speech), to recognise echo. */
  private spoken = "";

  constructor(private ws: WebSocket, readonly userId: string, private session: Session, opts: { lang?: Lang; voice?: string; bargeIn?: boolean }) {
    this.lang = opts.lang;
    this.voice = opts.voice;
    this.bargeIn = opts.bargeIn !== false;
    calls.get(userId)?.end(4001, "Started on another device");
    calls.set(userId, this);
    this.send({ type: "ready", session: { id: session.id, siteName: session.siteName, docId: session.docId } });
    this.timers.push(setTimeout(() => this.end(4008, "Call time limit reached"), config.live.maxMinutes * 60_000));
    // Nothing from the app for 2 minutes (no audio, no text): it is gone.
    this.timers.push(setInterval(() => Date.now() - this.lastInput > 120_000 && this.end(4002, "No audio"), 10_000));
    if (config.live.filler) for (const l of LANGS) void filler(l);
    // The user is about to ask: open the search / model connections now, and keep them open.
    void warmConnections();
    this.timers.push(setInterval(() => void warmConnections(), 60_000));
  }

  send(obj: object) {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(obj));
  }
  private sendAudio(pcm: Buffer) {
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.ws.send(pcm, { binary: true });
    const ms = (pcm.length / 2 / SAMPLE_RATE) * 1000;
    this.playingUntil = Math.max(Date.now(), this.playingUntil) + ms;
    this.echoUntil = this.playingUntil + ECHO_TAIL_MS;
  }
  /** The phone is (probably) still playing the agent's voice: audio arrives far faster than it plays. */
  private agentTalking() {
    return Date.now() < this.playingUntil + PLAYBACK_SLACK_MS;
  }
  /**
   * Without echo cancelling (bargeIn off) the microphone hears the agent, and recognition even
   * invents words from it: ignore all speech while it talks and for the echo tail after.
   */
  private deaf() {
    return !this.bargeIn && (this.agentTalking() || Date.now() < this.echoUntil);
  }
  /** Heard text that is just the agent's own voice from the speaker, now or a moment ago. */
  private echoOfAgent(text: string) {
    return Date.now() < this.echoUntil - ECHO_TAIL_MS + ECHO_MATCH_MS && isEcho(text, this.spoken);
  }
  private fail(code: string, message: string, fatal = false) {
    this.send({ type: "error", code, message, fatal });
    if (fatal) this.end(4000, message);
  }

  // ----- input -----

  onBinary(data: Buffer) {
    this.lastInput = Date.now();
    if (this.muted || this.closed) return;
    if (!this.stt || this.stt.closed) this.openStt();
    this.stt!.send(data);
  }

  onJson(m: any) {
    this.lastInput = Date.now();
    switch (m?.type) {
      case "text": {
        const text = String(m.text ?? "").trim().slice(0, 2000);
        if (text) {
          this.cancelReply();
          this.carry = ""; // a typed question stands alone
          void this.answer(text, detectScriptLang(text) ?? undefined);
        }
        return;
      }
      case "interrupt":
        return this.cancelReply();
      case "mute":
        this.muted = !!m.muted;
        // Nothing is sent to Sarvam while muted; its stream would time out anyway.
        if (this.muted) this.stt?.close();
        return;
      case "config":
        if ("lang" in m) {
          this.lang = m.lang === null ? undefined : (asLang(m.lang) ?? this.lang);
          this.stt?.close(); // reopened with the new language on the next audio
        }
        return;
      case "ping":
        return this.send({ type: "pong" });
    }
  }

  private openStt() {
    this.stt = new SttStream(this.lang, {
      onSpeechStart: () => this.send({ type: "speech", active: true }),
      onSpeechEnd: () => this.send({ type: "speech", active: false }),
      onPartial: (text) => {
        // The agent's own voice, now or a moment ago (recognition lags): never the user's turn.
        if (!text.trim() || this.echoOfAgent(text) || this.deaf()) return;
        const talking = this.agentTalking();
        if (talking || this.reply) {
          if (!this.bargeIn) return;
          // While the agent speaks only real words stop it: not its own voice (echo), "hmm" or noise.
          if (talking && !isBargeIn(text, this.spoken, 3)) return;
          this.cancelReply();
        }
        this.send({ type: "partial", text });
      },
      onFinal: (text, lang) => {
        if (!text.trim() || this.deaf()) return;
        const talking = this.agentTalking();
        if ((talking || this.reply) && !this.bargeIn) return;
        if (this.echoOfAgent(text) || (talking && !isBargeIn(text, this.spoken))) return;
        this.cancelReply();
        void this.answer(text, lang);
      },
      onError: (message, fatal) => {
        console.warn("[live] stt:", message);
        if (fatal) this.fail("stt_failed", "Speech recognition is not available right now.");
      },
    });
  }

  // ----- replies -----

  /** Stop the reply now: no more text, no more audio; the app drops what it has queued. */
  private cancelReply() {
    const r = this.reply;
    // All audio may be sent already while the phone is still playing it: that stops too.
    const talking = this.agentTalking();
    this.playingUntil = 0;
    // The phone stops playing now; what the microphone already heard is still recognised for a moment.
    if (talking) this.echoUntil = Date.now() + ECHO_TAIL_MS;
    if (!r && !talking) return;
    this.reply = undefined;
    if (r) {
      r.abort.abort();
      r.tts?.cancel();
      // Cut off before any answer: the next utterance probably continues this question.
      if (!r.started) this.carry = r.text;
    }
    this.send({ type: "interrupted" });
  }

  private async answer(heard: string, heardLang: Lang | undefined) {
    const text = this.carry ? `${this.carry} ${heard}` : heard;
    this.carry = "";
    const r: Reply = { id: ++this.replies, text, abort: new AbortController(), started: false };
    // Turn timing, logged once the first audio goes out: where the wait was.
    const t0 = Date.now();
    const at: { token?: number; speech?: number; audio?: number } = {};
    this.reply = r;
    const live = () => this.reply === r && !this.closed;
    const now = new Date().toISOString();
    this.send({ type: "user", text, lang: heardLang });
    this.send({ type: "thinking" });

    const stop = (code: string, message: string, fatal = false) => {
      if (this.reply === r) this.reply = undefined;
      this.fail(code, message, fatal);
    };
    const missing = missingKeys();
    if (missing.length) return stop("not_configured", `Server is missing ${missing.join(", ")}`);
    const session = getSession(this.userId, this.session.id);
    if (!session) return stop("session_gone", "This conversation is not available any more.", true);
    const docId = session.docId ?? undefined;
    if (docId && documents.get(docId)?.status !== "ready")
      return stop("manual_missing", "This site's manual is not available any more. Choose another manual.");

    // Fill the wait for the manual lookup, in the language just heard.
    const fillLang = this.lang ?? heardLang ?? detectScriptLang(text) ?? "en";
    // Keep the last reply's words while its echo may still come back.
    if (Date.now() > this.echoUntil - ECHO_TAIL_MS + ECHO_MATCH_MS) this.spoken = "";
    if (config.live.filler && !isSmallTalk(text)) {
      void filler(fillLang).then((pcm) => {
        if (pcm && live() && !r.started) {
          this.spoken += ` ${FILLER_TEXT[fillLang]}`;
          this.sendAudio(pcm);
        }
      });
    }

    const history: ChatMessage[] = listMessages(session.id, { limit: 12 }).map((m) => ({
      id: m.id, role: m.role, content: m.content, lang: m.lang, sources: m.sources, createdAt: m.createdAt,
    }));
    // The call's language if one was chosen; otherwise the language just spoken (or typed in Gujarati /
    // Hindi script); otherwise the model detects it from the question. Not the saved preference: on
    // "Auto" the user expects the answer in the language they used.
    const lang = this.lang ?? heardLang ?? undefined;
    let written = "";
    let spokenUpTo = 0;
    const startTts = (l: Lang) => {
      r.lang = l;
      r.tts ??= new TtsStream(
        l,
        this.voice,
        (pcm) => {
          if (!live()) return;
          if (!at.audio) {
            at.audio = Date.now();
            console.log(`[live] turn: first token ${(at.token ?? at.audio) - t0}ms · first sentence ${(at.speech ?? at.audio) - t0}ms · first audio ${at.audio - t0}ms`);
          }
          this.sendAudio(pcm);
        },
        (msg) => console.warn("[live] tts:", msg),
      );
    };
    const speakDone = (final: boolean) => {
      if (!r.tts) return;
      // The first piece may end at a comma: speech starts before the whole first sentence is written.
      const cut = final ? written.length : completeSentenceEnd(written) || (spokenUpTo === 0 ? firstClauseEnd(written) : 0);
      if (cut <= spokenUpTo) return;
      const say = speakableText(written.slice(spokenUpTo, cut));
      spokenUpTo = cut;
      if (say) {
        this.spoken += ` ${say}`;
        at.speech ??= Date.now();
        r.tts.push(say);
      }
    };

    try {
      const result = await answerQuestion(text, history, {
        spoken: true,
        docId,
        lang,
        signal: r.abort.signal,
        onLang: (l) => {
          if (!live()) return;
          this.send({ type: "meta", lang: l });
          startTts(l);
        },
        onToken: (piece) => {
          if (!live()) return;
          r.started = true;
          at.token ??= Date.now();
          written += piece;
          this.send({ type: "token", text: piece });
          speakDone(false);
        },
      });
      if (!live()) return;
      // Answers that skip the model (nothing indexed yet) arrive whole.
      if (!written && result.answer) {
        written = result.answer;
        this.send({ type: "meta", lang: result.lang });
        this.send({ type: "token", text: result.answer });
        startTts(result.lang);
      }
      speakDone(true);
      r.tts?.end();
      const [userMessage, assistantMessage] = appendMessages(session.id, [
        { id: randomUUID(), role: "user", content: text, lang: detectScriptLang(text) ?? result.lang, createdAt: now },
        { id: randomUUID(), role: "assistant", content: result.answer, lang: result.lang, sources: result.sources, createdAt: new Date().toISOString() },
      ]);
      touchSession(session.id);
      this.send({ type: "reply_done", userMessage, assistantMessage, found: result.found });
      await r.tts?.done;
      if (!live()) return;
      this.send({ type: "audio_done" });
      this.reply = undefined;
    } catch (e: any) {
      if (r.abort.signal.aborted) {
        // Talked over after part of the answer: keep what was said, so "and the next step?" works.
        if (r.started && written.trim()) {
          appendMessages(session.id, [
            { id: randomUUID(), role: "user", content: text, lang: detectScriptLang(text) ?? r.lang ?? "en", createdAt: now },
            { id: randomUUID(), role: "assistant", content: `${written.trim()} …`, lang: r.lang ?? "en", createdAt: new Date().toISOString() },
          ]);
          touchSession(session.id);
        }
        return;
      }
      console.error("[live] answer:", e);
      r.tts?.cancel();
      if (live()) {
        this.reply = undefined;
        this.fail("answer_failed", e?.message || "Could not answer");
      }
    }
  }

  end(code = 1000, reason = "") {
    if (this.closed) return;
    this.closed = true;
    this.cancelReply();
    this.stt?.close();
    for (const t of this.timers) clearTimeout(t);
    if (calls.get(this.userId) === this) calls.delete(this.userId);
    try {
      this.ws.close(code, reason.slice(0, 120));
    } catch {}
  }
}

// ---------- the endpoint ----------

/** Accept live calls on the HTTP server (same port as the API). */
export function attachLive(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  server.on("upgrade", (req, socket, head) => {
    const path = (req.url ?? "").split("?")[0];
    if (path !== LIVE_PATH) return; // not ours (another handler or none: the socket is left alone)
    if (!liveAvailable()) {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => greet(ws));
  });
}

/** Wait for {type:"start", token, sessionId}; everything before it is ignored. */
function greet(ws: WebSocket) {
  let call: LiveCall | undefined;
  const deadline = setTimeout(() => !call && ws.close(4003, "No start message"), 10_000);
  ws.on("message", (data: RawData, isBinary: boolean) => {
    if (call) {
      if (isBinary) call.onBinary(Buffer.isBuffer(data) ? data : Buffer.concat(data as Buffer[]));
      else {
        try {
          call.onJson(JSON.parse(String(data)));
        } catch {}
      }
      return;
    }
    if (isBinary) return;
    let m: any;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (m?.type !== "start") return;
    clearTimeout(deadline);
    const claims = typeof m.token === "string" ? verifyAccessToken(m.token) : null;
    if (!claims) {
      ws.send(JSON.stringify({ type: "error", code: "unauthorized", message: "Please sign in again", fatal: true }));
      return ws.close(4401, "unauthorized");
    }
    const session = typeof m.sessionId === "string" ? getSession(claims.sub, m.sessionId) : undefined;
    if (!session) {
      ws.send(JSON.stringify({ type: "error", code: "not_found", message: "Conversation not found", fatal: true }));
      return ws.close(4404, "not found");
    }
    call = new LiveCall(ws, claims.sub, session, {
      lang: asLang(m.lang),
      voice: typeof m.voice === "string" ? m.voice : undefined,
      bargeIn: m.bargeIn !== false,
    });
  });
  ws.on("close", () => {
    clearTimeout(deadline);
    call?.end();
  });
  ws.on("error", () => call?.end());
}
