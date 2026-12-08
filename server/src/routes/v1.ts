// API for the mobile SDK. Every route except /auth/* needs "Authorization: Bearer <access token>".
// Mounted before the web app's BASIC_AUTH check, which knows nothing about these tokens.
import express, { Router, type ErrorRequestHandler, type Request } from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config, missingKeys } from "../config.js";
import { documents, type ChatMessage, type Lang } from "../store.js";
import { requireUser, rateLimit } from "../auth/middleware.js";
import { issueRefreshToken, revokeRefreshToken, rotateRefreshToken, sameSecret, signAccessToken } from "../auth/tokens.js";
import { cleanName, findOrCreateUser, getUser, normalizePhone, setPreferredLang, type User } from "../services/users.js";
import {
  appendMessages, getSession, listMessages, listSessions, resolveSite, searchSites, setSessionDoc, type Message, type Session,
} from "../services/sites.js";
import { groups } from "../services/groups.js";
import { answerQuestion, type AnswerResult } from "../services/rag.js";
import { detectScriptLang } from "../services/language.js";
import { voiceRouter } from "./voice.js";

export const v1Router = Router();
v1Router.use(express.json({ limit: "1mb" }));

const LANGS = ["en", "hi", "gu"] as const;
const asLang = (v: unknown): Lang | undefined => (LANGS.includes(v as Lang) ? (v as Lang) : undefined);

function tokensFor(user: User, deviceId?: string) {
  const access = signAccessToken(user);
  const refresh = issueRefreshToken(user.id, deviceId);
  return {
    user,
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
  };
}

// ---------- auth ----------

const loginLimit = rateLimit({ windowMs: 15 * 60_000, max: 10 });

v1Router.post("/auth/login", loginLimit, (req, res) => {
  if (!config.sdk.accessCode) return res.status(503).json({ error: "Login is not set up on the server (SDK_ACCESS_CODE)", code: "not_configured" });
  const { accessCode, name: rawName, phone: rawPhone, deviceId } = req.body ?? {};
  if (typeof accessCode !== "string" || !sameSecret(accessCode.trim(), config.sdk.accessCode))
    return res.status(401).json({ error: "Wrong password", code: "bad_access_code" });
  const name = cleanName(rawName);
  if (name.length < 2) return res.status(400).json({ error: "Enter your name", code: "name_required" });
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawPhone && !phone) return res.status(400).json({ error: "That phone number does not look right", code: "bad_phone" });
  const user = findOrCreateUser(name, phone);
  res.json(tokensFor(user, typeof deviceId === "string" ? deviceId.slice(0, 100) : undefined));
});

v1Router.post("/auth/refresh", rateLimit({ windowMs: 60_000, max: 30 }), (req, res) => {
  const token = req.body?.refreshToken;
  const rotated = typeof token === "string" ? rotateRefreshToken(token) : null;
  const user = rotated && getUser(rotated.userId);
  if (!rotated || !user) return res.status(401).json({ error: "Please sign in again", code: "refresh_invalid" });
  const access = signAccessToken(user);
  res.json({
    user,
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: rotated.refresh.token,
    refreshTokenExpiresAt: rotated.refresh.expiresAt,
  });
});

v1Router.post("/auth/logout", (req, res) => {
  if (typeof req.body?.refreshToken === "string") revokeRefreshToken(req.body.refreshToken);
  res.json({ ok: true });
});

// Everything below needs a signed-in user.
v1Router.use(requireUser);

const me = (req: Request) => req.user!.id;

v1Router.get("/me", (req, res) => {
  const user = getUser(me(req));
  user ? res.json(user) : res.status(401).json({ error: "Account no longer exists", code: "unauthorized" });
});

v1Router.patch("/me", (req, res) => {
  if ("preferredLang" in (req.body ?? {})) setPreferredLang(me(req), asLang(req.body.preferredLang) ?? null);
  res.json(getUser(me(req)));
});

// ---------- manuals ----------

/** The manuals a session can be answered from: one entry per category, as in the web app's picker. */
v1Router.get("/manuals", (_req, res) => {
  res.json(
    groups().map((g) => ({
      id: g.primary.id,
      name: g.name,
      company: g.primary.company,
      manufacturer: g.primary.manufacturer,
      manuals: g.manuals.length,
      drawings: g.drawings.length,
      pages: [...g.manuals, ...g.drawings].reduce((s, d) => s + d.pages, 0),
    })),
  );
});

/** PDF of a source, for the page preview. Append #page=N in a PDF viewer. */
v1Router.get("/documents/:id/file", (req, res) => {
  const d = documents.get(req.params.id);
  if (!d || d.status !== "ready") return res.status(404).json({ error: "Not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(d.name)}"`);
  res.sendFile(path.join(config.uploadDir, d.fileName));
});

// ---------- sites ----------

v1Router.get("/sites", (req, res) => {
  res.json(searchSites(me(req), String(req.query.q ?? "").slice(0, 120)));
});

v1Router.post("/sites/resolve", (req, res) => {
  const { name, siteId, createNew } = req.body ?? {};
  res.json(
    resolveSite(me(req), {
      name: typeof name === "string" ? name : undefined,
      siteId: typeof siteId === "string" ? siteId : undefined,
      createNew: createNew === true,
    }),
  );
});

// ---------- sessions ----------

v1Router.get("/sessions", (req, res) => res.json(listSessions(me(req))));

function ownSession(req: Request): Session {
  const s = getSession(me(req), String(req.params.id));
  if (!s) throw Object.assign(new Error("Session not found"), { status: 404 });
  return s;
}

v1Router.get("/sessions/:id", (req, res) => {
  const session = ownSession(req);
  res.json({ session, messages: listMessages(session.id, { limit: 20 }) });
});

v1Router.patch("/sessions/:id", (req, res) => {
  const session = ownSession(req);
  if ("docId" in (req.body ?? {})) {
    const docId = req.body.docId === null ? null : String(req.body.docId);
    if (docId && documents.get(docId)?.status !== "ready") return res.status(400).json({ error: "That manual is not available" });
    setSessionDoc(session, docId);
  }
  res.json(ownSession(req));
});

v1Router.get("/sessions/:id/messages", (req, res) => {
  const session = ownSession(req);
  const before = Number(req.query.before) || undefined;
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  res.json(listMessages(session.id, { before, limit }));
});

// ---------- chat ----------

type Turn = { session: Session; message: string; docId?: string; lang?: Lang; history: ChatMessage[]; now: string };

function beginTurn(req: Request): Turn {
  const session = ownSession(req);
  const message = String(req.body?.message ?? "").trim().slice(0, 4000);
  if (!message) throw Object.assign(new Error("message is required"), { status: 400 });
  const missing = missingKeys();
  if (missing.length) throw Object.assign(new Error(`Server is missing ${missing.join(", ")}`), { status: 503 });
  // A manual picked in this request becomes the session's manual.
  const picked = typeof req.body?.docId === "string" && req.body.docId ? req.body.docId : undefined;
  if (picked && picked !== session.docId) {
    if (documents.get(picked)?.status !== "ready") throw Object.assign(new Error("That manual is not available"), { status: 400 });
    setSessionDoc(session, picked);
  }
  const docId = picked ?? session.docId ?? undefined;
  if (docId && documents.get(docId)?.status !== "ready")
    throw Object.assign(new Error("This site's manual is not available any more. Choose another manual."), { status: 409, code: "manual_missing" });
  const lang = asLang(req.body?.lang) ?? asLang(getUser(me(req))?.preferredLang);
  // The RAG pipeline reads the last few turns; 12 messages covers what it uses.
  const history: ChatMessage[] = listMessages(session.id, { limit: 12 }).map((m) => ({
    id: m.id, role: m.role, content: m.content, lang: m.lang, sources: m.sources, createdAt: m.createdAt,
  }));
  return { session, message, docId, lang, history, now: new Date().toISOString() };
}

function finishTurn(t: Turn, result: AnswerResult) {
  const user: Omit<Message, "seq"> = { id: randomUUID(), role: "user", content: t.message, lang: detectScriptLang(t.message) ?? result.lang, createdAt: t.now };
  const bot: Omit<Message, "seq"> = {
    id: randomUUID(), role: "assistant", content: result.answer, lang: result.lang, sources: result.sources, createdAt: new Date().toISOString(),
  };
  const [userMessage, assistantMessage] = appendMessages(t.session.id, [user, bot]);
  return { sessionId: t.session.id, userMessage, assistantMessage, found: result.found };
}

v1Router.post("/sessions/:id/chat", async (req, res, next) => {
  try {
    const turn = beginTurn(req);
    const result = await answerQuestion(turn.message, turn.history, { docId: turn.docId, lang: turn.lang });
    res.json(finishTurn(turn, result));
  } catch (e) {
    next(e);
  }
});

/**
 * Streaming answer, newline-delimited JSON (same events as the web app's /api/chat/stream):
 *   {"type":"meta","lang":"en"} · {"type":"token","text":"..."} · {"type":"done",...} · {"type":"error","error":"..."}
 */
v1Router.post("/sessions/:id/chat/stream", async (req, res) => {
  const turn = beginTurn(req);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(JSON.stringify(obj) + "\n");
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abort.abort();
  });
  try {
    const result = await answerQuestion(turn.message, turn.history, {
      onLang: (lang) => send({ type: "meta", lang }),
      onToken: (text) => send({ type: "token", text }),
      signal: abort.signal,
      docId: turn.docId,
      lang: turn.lang,
    });
    if (abort.signal.aborted) return;
    send({ type: "done", ...finishTurn(turn, result) });
  } catch (e: any) {
    if (abort.signal.aborted) return;
    console.error("[v1 chat]", e);
    send({ type: "error", error: e?.message || "Failed to answer" });
  } finally {
    res.end();
  }
});

// ---------- voice (same handlers as the web app) ----------

v1Router.use("/voice", voiceRouter);

// Errors as JSON with their status: 400 bad input, 404 not someone else's session, 409 ...
// Errors given a status on purpose show their message; anything unexpected is logged and hidden.
const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = Number(err?.status) || 500;
  if (!err?.status) console.error("[v1]", err);
  res.status(status).json({ error: err?.status ? err.message : "Something went wrong", ...(err?.code ? { code: err.code } : {}) });
};
v1Router.use(onError);
