import { Router } from "express";
import { randomUUID } from "node:crypto";
import { conversations, documents, type ChatMessage, type Conversation, type Lang } from "../store.js";
import { answerQuestion, type AnswerResult } from "../services/rag.js";
import { detectScriptLang } from "../services/language.js";
import { missingKeys } from "../config.js";

export const chatRouter = Router();
export const conversationsRouter = Router();

type Turn = { message: string; convo: Partial<Conversation> & { id: string; messages: ChatMessage[] }; now: string; docId?: string; lang?: Lang };

function beginTurn(body: any): Turn | { error: string } {
  const message = String(body?.message || "").trim();
  if (!message) return { error: "message is required" };
  const missing = missingKeys();
  if (missing.length) return { error: `Server is missing ${missing.join(", ")} in server/.env` };
  const now = new Date().toISOString();
  const convo = (body?.conversationId ? conversations.get(body.conversationId) : undefined) ?? {
    id: randomUUID().slice(0, 8),
    title: message.slice(0, 60),
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  // Each conversation is answered from ONE manual (the company the user picked in the UI).
  const docId = typeof body?.docId === "string" && body.docId ? body.docId : convo.docId;
  if (docId && documents.get(docId)?.status !== "ready") {
    return { error: "That manual is not available any more. Start a new chat and choose a manual." };
  }
  convo.docId = docId;
  // Answer language chosen in the UI; absent = auto-detect.
  const lang = ["en", "hi", "gu"].includes(body?.lang) ? (body.lang as Lang) : undefined;
  return { message, convo, now, docId, lang };
}

function finishTurn({ message, convo, now }: Turn, result: AnswerResult) {
  const userMsg: ChatMessage = {
    id: randomUUID(),
    role: "user",
    content: message,
    lang: detectScriptLang(message) ?? result.lang,
    createdAt: now,
  };
  const botMsg: ChatMessage = {
    id: randomUUID(),
    role: "assistant",
    content: result.answer,
    lang: result.lang,
    sources: result.sources,
    createdAt: new Date().toISOString(),
  };
  convo.messages.push(userMsg, botMsg);
  convo.updatedAt = botMsg.createdAt;
  conversations.upsert(convo as Conversation);
  return { conversationId: convo.id, userMessage: userMsg, assistantMessage: botMsg, found: result.found };
}

chatRouter.post("/", async (req, res) => {
  const turn = beginTurn(req.body);
  if ("error" in turn) return res.status(400).json(turn);
  try {
    const result = await answerQuestion(turn.message, turn.convo.messages.slice(), { docId: turn.docId, lang: turn.lang });
    res.json(finishTurn(turn, result));
  } catch (e: any) {
    console.error("[chat] error:", e);
    res.status(500).json({ error: e?.message || "Failed to answer" });
  }
});

/**
 * Streaming variant: newline-delimited JSON.
 *   {"type":"meta","lang":"en"|"hi"|"gu"}   (once, before the first token)
 *   {"type":"token","text":"..."}   (many, as the answer is generated)
 *   {"type":"done", ...same payload as POST /api/chat}
 *   {"type":"error","error":"..."}
 */
chatRouter.post("/stream", async (req, res) => {
  const turn = beginTurn(req.body);
  if ("error" in turn) return res.status(400).json(turn);

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(JSON.stringify(obj) + "\n");

  // Stop the LLM call if the browser goes away mid-answer (tab closed, new chat).
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abort.abort();
  });

  try {
    const result = await answerQuestion(turn.message, turn.convo.messages.slice(), {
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
    console.error("[chat] error:", e);
    send({ type: "error", error: e?.message || "Failed to answer" });
  } finally {
    res.end();
  }
});

conversationsRouter.get("/", (_req, res) =>
  res.json(
    [...conversations.all()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ messages, ...c }) => ({
        ...c,
        messageCount: messages.length,
        lastMessage: messages[messages.length - 1]?.content.slice(0, 120) ?? "",
        languages: [...new Set(messages.map((m) => m.lang))],
      })),
  ),
);

conversationsRouter.get("/:id", (req, res) => {
  const c = conversations.get(req.params.id);
  c ? res.json(c) : res.status(404).json({ error: "Not found" });
});

conversationsRouter.delete("/:id", (req, res) => {
  conversations.remove(req.params.id);
  res.json({ ok: true });
});

export function stats() {
  const docs = documents.all();
  const ready = docs.filter((d) => d.status === "ready");
  return {
    totalDocuments: docs.length,
    readyDocuments: ready.length,
    processingDocuments: docs.filter((d) => !["ready", "failed"].includes(d.status)).length,
    failedDocuments: docs.filter((d) => d.status === "failed").length,
    indexedPages: ready.reduce((s, d) => s + d.pages, 0),
    knowledgeChunks: ready.reduce((s, d) => s + d.chunks, 0),
    conversations: conversations.all().length,
    questionsAsked: conversations.all().reduce((s, c) => s + c.messages.filter((m) => m.role === "user").length, 0),
  };
}
