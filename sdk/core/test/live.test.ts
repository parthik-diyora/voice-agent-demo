// Runs the SDK against a real DocVoice server. Skipped unless DOCVOICE_TEST_URL is set:
//   DOCVOICE_TEST_URL=http://127.0.0.1:4600 DOCVOICE_TEST_CODE=<SDK_ACCESS_CODE> npm test
// It signs in as "SDK Test <time>" and creates a site of that name, on the server it points at.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocVoiceClient, memoryStorage, type DocVoiceError, type OpenedSite } from "../src/index.js";

const baseUrl = process.env.DOCVOICE_TEST_URL;
const accessCode = process.env.DOCVOICE_TEST_CODE ?? "";

test("live: sign in, open a site, ask, resume, refresh, sign out", { skip: !baseUrl && "DOCVOICE_TEST_URL not set" }, async () => {
  const storage = memoryStorage();
  const stamp = Date.now().toString(36);
  const c = createDocVoiceClient({ baseUrl: baseUrl!, storage });

  await assert.rejects(c.auth.login({ accessCode: "wrong", name: "x" }), (e: DocVoiceError) => e.code === "bad_access_code");
  const user = await c.auth.login({ accessCode, name: `SDK Test ${stamp}` });
  assert.equal(c.auth.state.status, "signed_in");

  // A fresh client (an app restart) picks up the saved sign-in.
  const restarted = createDocVoiceClient({ baseUrl: baseUrl!, storage });
  assert.equal((await restarted.auth.restore())?.id, user.id);

  const site = `Test Tower ${stamp}`;
  const first = (await c.sites.resolve(site)) as OpenedSite;
  assert.equal(first.match, "new");
  assert.equal(first.resumed, false);

  const pieces: string[] = [];
  const result = await c.chat.stream(first.session.id, "Hello", { onToken: (t) => pieces.push(t) });
  assert.equal(result.assistantMessage.content, pieces.join("").trim() || result.assistantMessage.content);
  assert.equal(result.assistantMessage.seq, 2);

  // Typing the site again, differently, continues the same conversation.
  const again = (await restarted.sites.resolve(site.toLowerCase() + ".")) as OpenedSite;
  assert.equal(again.match, "exact");
  assert.equal(again.session.id, first.session.id);
  assert.equal(again.resumed, true);
  assert.deepEqual(again.messages.map((m) => m.role), ["user", "assistant"]);

  const near = await c.sites.resolve(`Test Towr ${stamp}`);
  assert.equal(near.match, "suggest");

  // An expired access token is refreshed without the app noticing.
  const saved = JSON.parse((await storage.getItem("docvoice.auth"))!);
  await storage.setItem("docvoice.auth", JSON.stringify({ ...saved, accessTokenExpiresAt: Date.now() - 1 }));
  const later = createDocVoiceClient({ baseUrl: baseUrl!, storage });
  assert.ok((await later.sessions.list()).some((s) => s.id === first.session.id));
  assert.notEqual(JSON.parse((await storage.getItem("docvoice.auth"))!).refreshToken, saved.refreshToken);

  await later.auth.logout();
  assert.equal(later.auth.state.status, "signed_out");
  await assert.rejects(later.sessions.list(), (e: DocVoiceError) => e.isSignedOut);
});

test("live: a voice call answers a typed question with text and speech", { skip: !baseUrl && "DOCVOICE_TEST_URL not set" }, async () => {
  const c = createDocVoiceClient({ baseUrl: baseUrl!, storage: memoryStorage() });
  await c.auth.login({ accessCode, name: `SDK Test ${Date.now().toString(36)}` });
  if (!(await c.voice.config()).live) return; // server without SARVAM_API_KEY
  const opened = (await c.sites.resolve(`Call Tower ${Date.now().toString(36)}`)) as OpenedSite;

  const seen: string[] = [];
  let audio = 0;
  let text = "";
  const done = new Promise<void>((resolve, reject) => {
    const call = c.live.connect(opened.session.id, {
      onAudio: (pcm) => (audio += pcm.byteLength),
      onEvent: (e) => {
        seen.push(e.type);
        if (e.type === "ready") call.sendText("Hello, what can you help me with?");
        if (e.type === "token") text += e.text;
        if (e.type === "error") reject(new Error(e.message));
        if (e.type === "audio_done") {
          call.close();
          resolve();
        }
      },
    });
    setTimeout(() => reject(new Error(`no reply; events: ${seen.join(",")}`)), 45_000);
  });
  await done;
  assert.ok(seen.includes("user") && seen.includes("reply_done"), seen.join(","));
  assert.ok(text.trim().length > 0, "reply text");
  assert.ok(audio > 16000, `reply audio: ${audio} bytes`); // more than half a second of speech
  const after = await c.sessions.get(opened.session.id);
  assert.deepEqual(after.messages.map((m) => m.role), ["user", "assistant"]);
});
