// Multilingual, document-grounded answering.
//
// Pipeline: detect language -> rewrite follow-up into standalone English search
// queries (the manual is English) -> hybrid retrieval (Pinecone vectors + exact
// code matching) -> grounded answer in the user's language with page citations.
import { documents, type ChatMessage, type ChatSource, type Lang } from "../store.js";
import { getEmbeddings, searchVectors } from "./vector.js";
import { extractCodes, keywordSearch } from "./chunks.js";
import { chatModel, invokeJson } from "./llm.js";
import { detectScriptLang, LANG_NAME, NOT_FOUND, NO_DOCS } from "./language.js";

export interface AnswerResult {
  answer: string;
  lang: Lang;
  sources: ChatSource[];
  found: boolean;
}

interface Retrieved {
  id: string;
  docId: string;
  docName: string;
  page: number;
  text: string;
  score: number;
}

interface Rewrite {
  language: Lang;
  standalone_question: string;
  search_queries: string[];
}

function historyText(history: ChatMessage[]): string {
  return history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 600)}`)
    .join("\n");
}

async function rewriteQuestion(question: string, history: ChatMessage[]): Promise<Rewrite> {
  const system = `You prepare search queries for an English technical manual (an elevator controller operation manual).
Given the conversation and the latest user message (which may be English, Hindi, Gujarati, romanized Hindi/Gujarati, or mixed), return JSON:
{"language":"en"|"hi"|"gu","standalone_question":string,"search_queries":[string,string,string]}
- language: the language the user is writing in. Romanized Hindi (e.g. "ye kaise kaam karta hai") => "hi". Romanized Gujarati (e.g. "aa kevi rite kaam kare che") => "gu". Plain English => "en".
- standalone_question: the latest question translated to English and made self-contained using the conversation (resolve "it", "this", "that fault", "next step", etc.).
- search_queries: 2-3 diverse English keyword-style queries for retrieving relevant manual sections. Keep codes, parameter names and fault codes exactly (e.g. "E30", "F1-02"). Use the manual's likely terminology (e.g. "motor parameter auto-tuning", "fault code", "encoder wiring").
- The message may be a speech transcript where codes are spelled out as words in any script, e.g. "ઈ થ્રી ઝીરો" / "ई थ्री ज़ीरो" / "E three zero" = "E30", "ઈસી વન સિક્સ ઝીરો એ" = "EC160A", "एफ वन डैश ज़ीरो टू" = "F1-02". Always write such codes in their exact compact form in standalone_question and search_queries.`;
  try {
    const r = await invokeJson<Rewrite>(
      system,
      `Conversation so far:\n${historyText(history) || "(none)"}\n\nLatest user message: ${question}`,
    );
    if (!["en", "hi", "gu"].includes(r.language)) r.language = "en";
    if (!Array.isArray(r.search_queries) || !r.search_queries.length) r.search_queries = [r.standalone_question || question];
    return r;
  } catch {
    return { language: "en", standalone_question: question, search_queries: [question] };
  }
}

async function retrieve(queries: string[], codeText: string): Promise<Retrieved[]> {
  const ready = documents.all().filter((d) => d.status === "ready");
  const byId = new Map<string, Retrieved>();
  if (!ready.length) return [];

  // One batched embedding request for all queries (instead of one request per query).
  const vectors = await getEmbeddings().embedDocuments(queries.slice(0, 4));

  await Promise.all(
    ready.map(async (doc) => {
      const results = await searchVectors(doc.id, vectors, 6);
      for (const list of results) {
        for (const h of list) {
          const prev = byId.get(h.id);
          if (!prev || prev.score < h.score) {
            byId.set(h.id, { id: h.id, docId: doc.id, docName: doc.name, page: h.page, text: h.text, score: h.score });
          }
        }
      }
      // Exact matches for fault/parameter codes get a strong score so they're always included.
      for (const c of keywordSearch(doc.id, extractCodes(codeText))) {
        const prev = byId.get(c.id);
        byId.set(c.id, { id: c.id, docId: doc.id, docName: doc.name, page: c.page, text: c.text, score: Math.max(prev?.score ?? 0, 0.9) });
      }
    }),
  );

  return [...byId.values()].sort((a, b) => b.score - a.score).slice(0, 10);
}

function answerSystemPrompt(lang: Lang): string {
  return `You are a friendly, helpful voice and chat assistant for an elevator controller manual.
Answer ONLY using the CONTEXT excerpts from the uploaded manual. Each excerpt is labelled with its page number.

Rules:
1. Reply entirely in ${LANG_NAME[lang]}.${lang !== "en" ? " Write naturally, the way a technician would speak it, not a stiff literal translation." : ""}
2. Keep product names, parameter codes, fault codes, terminal names, units and technical terms exactly as written in the manual (in English), e.g. EC160A, F1-02, E30, encoder, autotuning.
3. Explain simply and clearly. Prefer short paragraphs or a short numbered list for procedures. Avoid long walls of text. Keep it suitable for being read aloud (no tables, no long code blocks).
4. Cite the page for every factual statement using the format [p. N] (always Latin digits and "p.", in every language), e.g. "... set F1-02 to 1 [p. 45]".
5. Never invent values, steps, codes or specifications that are not in the context. If the context only partly answers, give what is there and say what is missing.
6. If the context does not contain the answer at all, reply with exactly this sentence and nothing else: ${NOT_FOUND[lang]}
7. Greetings / small talk / "what can you do": reply briefly and friendly in ${LANG_NAME[lang]} without citations, and invite a question about the manual.`;
}

export async function answerQuestion(
  question: string,
  history: ChatMessage[],
  stream: { onLang?: (lang: Lang) => void; onToken?: (text: string) => void; signal?: AbortSignal } = {},
): Promise<AnswerResult> {
  const { onLang, onToken, signal } = stream;
  const t0 = Date.now();
  // Nothing indexed: answer straight away without spending an LLM call.
  if (!documents.all().some((d) => d.status === "ready")) {
    const lang = detectScriptLang(question) ?? "en";
    return { answer: NO_DOCS[lang], lang, sources: [], found: false };
  }
  const rewrite = await rewriteQuestion(question, history);
  const t1 = Date.now();
  // Language is always auto-detected: native script wins; for Latin text the LLM decides
  // (English vs romanized Hindi/Gujarati).
  const lang: Lang = detectScriptLang(question) ?? rewrite.language;
  onLang?.(lang);
  signal?.throwIfAborted();

  const queries = [rewrite.standalone_question, ...rewrite.search_queries].filter(Boolean);
  const chunks = await retrieve(queries, `${question} ${rewrite.standalone_question}`);

  const t2 = Date.now();

  const context = chunks.length
    ? chunks
        .slice()
        .sort((a, b) => a.page - b.page)
        .map((c) => `[Page ${c.page}]\n${c.text}`)
        .join("\n\n---\n\n")
    : "(no relevant excerpts found)";

  const messages = [
    { role: "system", content: answerSystemPrompt(lang) },
    ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: `CONTEXT:\n${context}\n\nQUESTION (${LANG_NAME[lang]} answer required): ${question}\n(English meaning: ${rewrite.standalone_question})`,
    },
  ];

  // Stream tokens to the caller as they arrive, so the user sees the answer immediately.
  let answer = "";
  let firstToken = 0;
  for await (const chunk of await chatModel(0.2).stream(messages, { signal })) {
    const piece = typeof chunk.content === "string" ? chunk.content : "";
    if (!piece) continue;
    if (!firstToken) firstToken = Date.now();
    answer += piece;
    onToken?.(piece);
  }
  answer = answer.trim();
  const t3 = Date.now();
  console.log(
    `[rag] rewrite ${t1 - t0}ms · retrieve ${t2 - t1}ms · first token ${(firstToken || t3) - t2}ms · answer ${t3 - t2}ms · total ${t3 - t0}ms`,
  );

  const found = !answer.includes(NOT_FOUND[lang]) && !answer.includes(NOT_FOUND.en);
  const cited = new Set([...answer.matchAll(/\[p(?:age)?\.?\s*(\d+)/gi)].map((m) => Number(m[1])));

  let sources: ChatSource[] = [];
  if (found && cited.size) {
    // One source per cited page, with the best-matching snippet for that page.
    const seen = new Set<number>();
    for (const c of chunks) {
      if (cited.has(c.page) && !seen.has(c.page)) {
        seen.add(c.page);
        sources.push({ docId: c.docId, docName: c.docName, page: c.page, snippet: c.text.slice(0, 280), score: c.score });
      }
    }
    sources.sort((a, b) => a.page - b.page);
  }

  return { answer, lang, sources, found };
}
