// Phone calls through a hosted voice agent (Sarvam): the agent does speech-to-text and
// text-to-speech itself and sends each caller question here as text.
//
//   POST /api/phone/ask
//   Header: x-api-key: <PHONE_API_KEY>
//   Body:   {"question": "...", "call_id": "...", "caller": "+91..."}   (call_id, caller optional)
//   Reply:  {"answer": "plain sentences to speak", "found": true, "lang": "en"}
//
// call_id keeps the conversation history of one call, so follow-ups ("and what about E31?") work.
import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { answerQuestion } from "../services/rag.js";
import { speakableText } from "../live/speech.js";
import { documents, type ChatMessage, type Lang } from "../store.js";
import { missingKeys } from "../config.js";

export const phoneRouter = Router();

const apiKey = process.env.PHONE_API_KEY?.trim() || "";
/** The manual calls are answered from. Empty = all manuals. */
const docId = process.env.PHONE_DOC_ID?.trim() || undefined;

const CALL_TTL_MS = 60 * 60 * 1000;
const calls = new Map<string, { history: ChatMessage[]; seen: number }>();

function keyOk(got: unknown): boolean {
  if (!apiKey || typeof got !== "string") return false;
  const a = Buffer.from(got);
  const b = Buffer.from(apiKey);
  return a.length === b.length && timingSafeEqual(a, b);
}

phoneRouter.post("/ask", async (req, res) => {
  if (!apiKey) return res.status(503).json({ error: "PHONE_API_KEY is not set on the server" });
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!keyOk(req.headers["x-api-key"]) && !keyOk(bearer)) return res.status(401).json({ error: "Invalid API key" });

  const question = String(req.body?.question ?? req.body?.query ?? req.body?.text ?? "").trim();
  if (!question) return res.status(400).json({ error: "question is required" });
  const missing = missingKeys();
  if (missing.length) return res.status(503).json({ error: `Server is missing ${missing.join(", ")}` });
  if (docId && documents.get(docId)?.status !== "ready") return res.status(503).json({ error: "PHONE_DOC_ID manual is not ready" });

  const now = Date.now();
  for (const [id, c] of calls) if (now - c.seen > CALL_TTL_MS) calls.delete(id);
  const callId = String(req.body?.call_id ?? req.body?.callId ?? "").slice(0, 100);
  const call = callId ? (calls.get(callId) ?? { history: [], seen: now }) : { history: [], seen: now };
  const lang = ["en", "hi", "gu"].includes(req.body?.lang) ? (req.body.lang as Lang) : undefined;

  try {
    const result = await answerQuestion(question, call.history.slice(), { docId, lang, spoken: true });
    const answer = speakableText(result.answer);
    const at = new Date().toISOString();
    call.history.push(
      { id: `${now}-u`, role: "user", content: question, lang: result.lang, createdAt: at },
      { id: `${now}-a`, role: "assistant", content: result.answer, lang: result.lang, createdAt: at },
    );
    call.history = call.history.slice(-12);
    call.seen = Date.now();
    if (callId) calls.set(callId, call);
    console.log(`[phone] ${req.body?.caller || "?"} ${callId || "-"} ${Date.now() - now}ms found=${result.found}`);
    res.json({ answer, found: result.found, lang: result.lang });
  } catch (e: any) {
    console.error("[phone] error:", e);
    res.status(500).json({ answer: "Sorry, I could not check the manual right now. Please try again.", error: e?.message });
  }
});
