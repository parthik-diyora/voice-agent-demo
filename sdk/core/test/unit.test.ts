import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocVoiceClient, DocVoiceError, memoryStorage, parseCitations, speakableText, completeSentenceEnd } from "../src/index.js";
import { LineBuffer, streamLines } from "../src/stream.js";
import type { AuthSession } from "../src/types.js";

const user = { id: "u1", name: "Ravi", phone: null, preferredLang: null, createdAt: "", lastLoginAt: "" };
const sessionFor = (n: number, accessTtl = 15 * 60_000): AuthSession => ({
  user,
  accessToken: `access-${n}`,
  accessTokenExpiresAt: Date.now() + accessTtl,
  refreshToken: `refresh-${n}`,
  refreshTokenExpiresAt: Date.now() + 30 * 86_400_000,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("LineBuffer joins pieces into lines", () => {
  const b = new LineBuffer();
  assert.deepEqual(b.push('{"a":'), []);
  assert.deepEqual(b.push('1}\n{"b":2}\n{"c"'), ['{"a":1}', '{"b":2}']);
  assert.deepEqual(b.push(":3}"), []);
  assert.deepEqual(b.flush(), ['{"c":3}']);
});

test("citations are parsed and removed for speech", () => {
  const text = "Set F1-02 to 1 [p. 45]. USL goes to S14 [d. 2]. See [p. 12-14, 20].";
  const c = parseCitations(text);
  assert.deepEqual(c.map((x) => [x.kind, x.pages]), [["page", [45]], ["drawing", [2]], ["page", [12, 13, 14, 20]]]);
  assert.equal(speakableText("**Set** F1-02 to 1 [p. 45]."), "Set F1-02 to 1.");
  assert.equal(completeSentenceEnd("1. Open the door [p. 3]. Then che"), "1. Open the door [p. 3].".length);
});

test("a request refreshes an expiring token first, and concurrent calls share one refresh", async () => {
  const storage = memoryStorage();
  storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1, 10_000))); // expires within the early window
  let refreshes = 0;
  const seenTokens: string[] = [];
  const fetch = async (url: string, init: any) => {
    if (url.endsWith("/auth/refresh")) {
      refreshes++;
      assert.equal(JSON.parse(init.body).refreshToken, "refresh-1");
      await new Promise((r) => setTimeout(r, 20));
      return json(200, sessionFor(2));
    }
    seenTokens.push(init.headers.Authorization);
    return json(200, user);
  };
  const c = createDocVoiceClient({ baseUrl: "https://x.test/", storage, fetch });
  assert.equal((await c.auth.restore())?.id, "u1");
  await Promise.all([c.me.get(), c.me.get(), c.sessions.list()]);
  assert.equal(refreshes, 1);
  assert.deepEqual([...new Set(seenTokens)], ["Bearer access-2"]);
  assert.equal(JSON.parse((await storage.getItem("docvoice.auth"))!).refreshToken, "refresh-2");
});

test("a 401 refreshes once and repeats the call; a rejected refresh signs the user out", async () => {
  const storage = memoryStorage();
  storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1)));
  let refreshOk = true;
  const fetch = async (url: string, init: any) => {
    if (url.endsWith("/auth/refresh")) return refreshOk ? json(200, sessionFor(2)) : json(401, { error: "Please sign in again", code: "refresh_invalid" });
    if (init.headers.Authorization === "Bearer access-2") return json(200, user);
    return json(401, { error: "expired", code: "unauthorized" });
  };
  const c = createDocVoiceClient({ baseUrl: "https://x.test", storage, fetch });
  const states: string[] = [];
  c.auth.onChange((s) => states.push(s.status));
  assert.equal((await c.me.get()).id, "u1");

  // Server rejects every token and the refresh: the app must be told to sign in again.
  storage.setItem("docvoice.auth", JSON.stringify(sessionFor(3)));
  const c2 = createDocVoiceClient({ baseUrl: "https://x.test", storage, fetch });
  const states2: string[] = [];
  c2.auth.onChange((s) => states2.push(s.status));
  refreshOk = false;
  await assert.rejects(c2.me.get(), (e: DocVoiceError) => e.isSignedOut);
  assert.deepEqual(states2, ["signed_out"]);
  assert.equal(await storage.getItem("docvoice.auth"), null);
  assert.deepEqual(states, ["signed_in"]);
});

test("offline: errors are network errors and the sign-in is kept", async () => {
  const storage = memoryStorage();
  storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1, 1000)));
  const fetch = async () => {
    throw new TypeError("Network request failed");
  };
  const c = createDocVoiceClient({ baseUrl: "https://x.test", storage, fetch });
  await assert.rejects(c.sessions.list(), (e: DocVoiceError) => e.isNetwork);
  assert.ok(await storage.getItem("docvoice.auth"));
});

test("server errors keep their message and code", async () => {
  const fetch = async () => json(404, { error: "Session not found" });
  const storage = memoryStorage();
  storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1)));
  const c = createDocVoiceClient({ baseUrl: "https://x.test", storage, fetch });
  await assert.rejects(c.sessions.get("nope"), (e: DocVoiceError) => e.status === 404 && e.message === "Session not found");
});

// ---- XMLHttpRequest transport, with a fake that behaves like React Native's ----

class FakeXHR {
  static script: { status: number; chunks: string[] };
  status = 0;
  readyState = 0;
  responseText = "";
  responseType = "";
  headers: Record<string, string> = {};
  onprogress: null | (() => void) = null;
  onreadystatechange: null | (() => void) = null;
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  ontimeout: null | (() => void) = null;
  aborted = false;
  open() {}
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  abort() {
    this.aborted = true;
  }
  send() {
    // React Native only delivers partial text when onprogress is set before send().
    const incremental = !!this.onprogress;
    const { status, chunks } = FakeXHR.script;
    let i = 0;
    const tick = () => {
      if (this.aborted) return;
      this.status = status;
      if (i < chunks.length) {
        this.responseText += chunks[i++];
        this.readyState = 3;
        if (incremental) {
          this.onreadystatechange?.();
          this.onprogress?.();
        }
        setTimeout(tick, 5);
      } else {
        this.readyState = 4;
        this.onload?.();
      }
    };
    setTimeout(tick, 5);
  }
}

test("XHR transport delivers lines while the response is still arriving", async () => {
  (globalThis as any).XMLHttpRequest = FakeXHR;
  try {
    FakeXHR.script = { status: 200, chunks: ['{"type":"meta","lang":"gu"}\n{"type":"tok', 'en","text":"હા"}\n', '{"type":"done"}'] };
    const got: string[] = [];
    const times: number[] = [];
    await streamLines(
      { url: "u", headers: {}, onLine: (l) => (got.push(JSON.parse(l).type), times.push(Date.now())) },
      { transport: "auto", idleTimeoutMs: 1000 },
    );
    assert.deepEqual(got, ["meta", "token", "done"]);
    assert.ok(times[1] - times[0] >= 0 && times[2] > times[0], "lines arrive over time, not all at the end");

    FakeXHR.script = { status: 401, chunks: ['{"error":"Not signed in","code":"unauthorized"}'] };
    await assert.rejects(
      streamLines({ url: "u", headers: {}, onLine: () => {} }, { transport: "xhr", idleTimeoutMs: 1000 }),
      (e: DocVoiceError) => e.status === 401 && e.code === "unauthorized",
    );

    FakeXHR.script = { status: 200, chunks: ["a\n", "b\n", "c\n", "d\n"] };
    const ctrl = new AbortController();
    const p = streamLines({ url: "u", headers: {}, signal: ctrl.signal, onLine: (l) => l === "b" && ctrl.abort() }, { transport: "xhr", idleTimeoutMs: 1000 });
    await assert.rejects(p, (e: DocVoiceError) => e.isAborted);
  } finally {
    delete (globalThis as any).XMLHttpRequest;
  }
});

test("chat.stream assembles tokens and returns the saved messages", async () => {
  (globalThis as any).XMLHttpRequest = FakeXHR;
  try {
    const done = { type: "done", sessionId: "s1", userMessage: { seq: 1 }, assistantMessage: { seq: 2, content: "Hello there" }, found: true };
    FakeXHR.script = {
      status: 200,
      chunks: ['{"type":"meta","lang":"en"}\n', '{"type":"token","text":"Hello"}\n{"type":"token","text":" there"}\n', JSON.stringify(done) + "\n"],
    };
    const storage = memoryStorage();
    storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1)));
    const c = createDocVoiceClient({ baseUrl: "https://x.test", storage, fetch: async () => json(200, {}), streamTransport: "xhr" });
    const pieces: string[] = [];
    let lang = "";
    const r = await c.chat.stream("s1", "hi", { onLang: (l) => (lang = l), onToken: (_t, all) => pieces.push(all) });
    assert.equal(lang, "en");
    assert.deepEqual(pieces, ["Hello", "Hello there"]);
    assert.equal(r.assistantMessage.seq, 2);

    FakeXHR.script = { status: 200, chunks: ['{"type":"token","text":"Hel"}\n'] };
    await assert.rejects(c.chat.stream("s1", "hi"), (e: DocVoiceError) => e.code === "incomplete_stream");
    FakeXHR.script = { status: 200, chunks: ['{"type":"error","error":"LLM down"}\n'] };
    await assert.rejects(c.chat.stream("s1", "hi"), (e: DocVoiceError) => e.message === "LLM down");
  } finally {
    delete (globalThis as any).XMLHttpRequest;
  }
});

test("voice.transcribe uploads through XHR (React Native file parts) and refreshes on 401", async () => {
  const sent: { auth: string; body: unknown }[] = [];
  class UploadXHR extends FakeXHR {
    send(body?: unknown) {
      sent.push({ auth: this.headers.Authorization, body });
      // First upload: expired token. After the refresh: the transcription.
      FakeXHR.script = sent.length === 1
        ? { status: 401, chunks: ['{"error":"expired","code":"unauthorized"}'] }
        : { status: 200, chunks: ['{"text":"E30 એટલે શું","lang":"gu"}'] };
      super.send();
    }
  }
  (globalThis as any).XMLHttpRequest = UploadXHR;
  try {
    const storage = memoryStorage();
    storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1)));
    const fetch = async (url: string) => (url.endsWith("/auth/refresh") ? json(200, sessionFor(2)) : json(500, {}));
    const realFetch = globalThis.fetch;
    (globalThis as any).fetch = fetch; // the refresh goes through the global fetch
    const c = createDocVoiceClient({ baseUrl: "https://x.test", storage });
    const r = await c.voice.transcribe({ uri: "file:///a.m4a", name: "a.m4a", type: "audio/mp4" }, "gu").finally(() => (globalThis.fetch = realFetch));
    assert.equal(r.text, "E30 એટલે શું");
    assert.deepEqual(sent.map((x) => x.auth), ["Bearer access-1", "Bearer access-2"]);
    assert.ok(sent[0].body instanceof FormData);
  } finally {
    delete (globalThis as any).XMLHttpRequest;
  }
});

// A WebSocket double: records what the app sends; the test plays the server.
class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  binaryType = "blob";
  sent: (string | ArrayBuffer)[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: unknown }) => void;
  onclose?: (e: { code: number; reason: string }) => void;
  onerror?: () => void;
  constructor(public url: string) {
    FakeSocket.all.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 0);
  }
  send(d: string | ArrayBuffer) {
    this.sent.push(d);
  }
  close() {
    this.readyState = 3;
  }
  server(obj: object | ArrayBuffer) {
    this.onmessage?.({ data: obj instanceof ArrayBuffer ? obj : JSON.stringify(obj) });
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code, reason: "" });
  }
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test("live call: starts with a fresh token, sends audio only when ready, reconnects after a drop", async () => {
  FakeSocket.all = [];
  const storage = memoryStorage();
  await storage.setItem("docvoice.auth", JSON.stringify(sessionFor(1)));
  const c = createDocVoiceClient({ baseUrl: "https://example.test", storage, fetch: async () => json(500, {}) });
  await c.auth.restore();
  const events: string[] = [];
  const states: string[] = [];
  const audio: number[] = [];
  const call = c.live.connect("s1", {
    onEvent: (e) => events.push(e.type),
    onAudio: (pcm) => audio.push(pcm.byteLength),
    onConnection: (s) => states.push(s),
  }, { lang: "hi", bargeIn: false, WebSocket: FakeSocket as any });

  await tick();
  const ws = FakeSocket.all[0];
  assert.equal(ws.url, "wss://example.test/api/v1/live");
  assert.equal(ws.binaryType, "arraybuffer");
  assert.deepEqual(JSON.parse(ws.sent[0] as string), { type: "start", token: "access-1", sessionId: "s1", lang: "hi", bargeIn: false });

  call.sendAudio(new Uint8Array(320)); // not ready yet: dropped
  assert.equal(ws.sent.length, 1);
  ws.server({ type: "ready", session: { id: "s1", siteName: "X", docId: null } });
  call.sendAudio(new Uint8Array(320));
  assert.ok(ws.sent[1] instanceof ArrayBuffer && (ws.sent[1] as ArrayBuffer).byteLength === 320);
  ws.server(new Uint8Array(640).buffer);
  ws.server({ type: "pong" });
  assert.deepEqual(audio, [640]);
  assert.deepEqual(events, ["ready"]); // pong is not an app event

  call.setMuted(true);
  call.sendAudio(new Uint8Array(320)); // muted: dropped
  assert.deepEqual(JSON.parse(ws.sent[ws.sent.length - 1] as string), { type: "mute", muted: true });

  ws.drop(1006); // network drop: reconnects, and the new connection is muted from the start
  assert.equal(states[states.length - 1], "reconnecting");
  await tick(600);
  const ws2 = FakeSocket.all[1];
  assert.ok(ws2, "reconnected");
  assert.equal(JSON.parse(ws2.sent[0] as string).type, "start");
  assert.deepEqual(JSON.parse(ws2.sent[1] as string), { type: "mute", muted: true });
  ws2.server({ type: "ready", session: { id: "s1", siteName: "X", docId: null } });
  assert.equal(states[states.length - 1], "open");

  ws2.server({ type: "error", code: "session_gone", message: "gone", fatal: true });
  ws2.drop(4000); // ended on purpose: no reconnect
  await tick(600);
  assert.equal(FakeSocket.all.length, 2);
  assert.equal(states[states.length - 1], "closed");
});
