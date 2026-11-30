// Multilingual, document-grounded answering.
//
// Pipeline: detect language -> rewrite follow-up into standalone English search
// queries (the manual is English) -> hybrid retrieval (Pinecone vectors + exact
// code matching) -> grounded answer in the user's language with page citations.
import { documents, type ChatMessage, type ChatSource, type DocumentRecord, type Lang } from "../store.js";
import { getEmbeddings, searchVectors } from "./vector.js";
import { bm25Search, extractCodes, extractFaultNumbers, faultCodeSearch, keywordSearch, nextChunks } from "./chunks.js";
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
  /** Latest message is only a greeting / thanks / acknowledgement, with no question in it. */
  smalltalk?: boolean;
}

function historyText(history: ChatMessage[]): string {
  return history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 600)}`)
    .join("\n");
}

/** "INVT EC160A" style label for prompts: which manual(s) this conversation is about. */
function manualLabel(docs: DocumentRecord[]): string {
  return docs.map((d) => d.company || d.name).join(", ");
}

export async function rewriteQuestion(question: string, history: ChatMessage[], manual = ""): Promise<Rewrite> {
  const system = `You prepare search queries for an English technical manual (a lift / elevator controller or lift inverter manual${manual ? `: ${manual}` : ""}).${manual ? ` The user has already chosen this manual; every question is about it.` : ""}
Given the conversation and the latest user message (which may be English, Hindi, Gujarati, romanized Hindi/Gujarati, or mixed), return JSON:
{"language":"en"|"hi"|"gu","smalltalk":boolean,"standalone_question":string,"search_queries":[string,string,string]}
- smalltalk: true when the latest message is ONLY a greeting, thanks, acknowledgement or goodbye and asks nothing new (e.g. "ok", "okay thanks", "got it", "theek hai", "ठीक है, धन्यवाद", "સારું, આભાર", "bye"), typos included. Then set standalone_question to the message itself and search_queries to []. Do NOT turn such a message back into the previous question. Words like "ok", "okay", "thanks", "hi", "bye" (and their typos) are not language evidence: for them use the language of the user's earlier messages, or "en" if there are none. false for anything that asks or requests something (including "ok, and what about E30?").
- language: the language the user is writing in. Romanized Hindi (e.g. "ye kaise kaam karta hai") => "hi". Romanized Gujarati (e.g. "aa kevi rite kaam kare che") => "gu". Plain English => "en".
- standalone_question: the latest question translated to English and made self-contained using the conversation (resolve "it", "this", "that fault", "next step", etc.). Translate faithfully: keep every negation and the exact behaviour the user wants (e.g. "દરવાજો બંધ ન થાય અને lift ચાલુ રહે" = "the door does not close and the lift keeps running"; "ब्रेक न खुले" = "the brake does not open" — never flip or drop a negation).
- search_queries: 3 diverse English keyword-style queries for retrieving relevant manual sections. Keep codes, terminal names, parameter / function codes and fault / alarm codes exactly (e.g. "E30", "F1-02", "S24", "L01", "OC1", "Er7"). Use the manual's likely terminology (e.g. "motor parameter auto-tuning", "fault code 42", "encoder wiring", "door open delay time", "multi-function input overload signal", "brake release delay").
- When the user describes a symptom (door opens late, lift stops, overload not detected...), at least one query should name the settings / parameters / input functions that control that behaviour, not just restate the symptom.
- The message may be a speech transcript where codes are spelled out as words in any script, e.g. "ઈ થ્રી ઝીરો" / "ई थ्री ज़ीरो" / "E three zero" = "E30", "ઈસી વન સિક્સ ઝીરો એ" = "EC160A", "एफ वन डैश ज़ीरो टू" = "F1-02". Always write such codes in their exact compact form in standalone_question and search_queries.`;
  try {
    const r = await invokeJson<Rewrite>(
      system,
      `Conversation so far:\n${historyText(history) || "(none)"}\n\nLatest user message: ${question}`,
    );
    if (!["en", "hi", "gu"].includes(r.language)) r.language = "en";
    r.smalltalk = r.smalltalk === true;
    if (!Array.isArray(r.search_queries) || !r.search_queries.length) r.search_queries = [r.standalone_question || question];
    return r;
  } catch {
    return { language: "en", standalone_question: question, search_queries: [question] };
  }
}

/**
 * Hybrid retrieval, merged with reciprocal rank fusion (RRF):
 *  - one vector ranking per search query (Pinecone)
 *  - one BM25 keyword ranking over all queries (exact manual terminology)
 *  - exact code matches (S24, F0_13, E30) and fault-table rows ("error 42"), which are
 *    pinned to the top because a code the user named is almost always the key chunk.
 * RRF only uses ranks, so cosine scores and BM25 scores never have to be compared directly.
 */
export async function retrieve(queries: string[], codeText: string, docId?: string, limit = 12): Promise<Retrieved[]> {
  // With a chosen manual only its namespace is searched, so companies never mix.
  const ready = readyDocs(docId);
  if (!ready.length) return [];
  const K = 60;
  const byId = new Map<string, Retrieved>();
  const add = (doc: DocumentRecord, c: { id: string; page: number; text: string }, rank: number, boost = 0) => {
    const s = 1 / (K + rank) + boost;
    const prev = byId.get(c.id);
    if (prev) prev.score += s;
    else byId.set(c.id, { id: c.id, docId: doc.id, docName: doc.company || doc.name, page: c.page, text: c.text, score: s });
  };

  // One batched embedding request for all queries (instead of one request per query).
  const vectors = await getEmbeddings().embedDocuments(queries.slice(0, 4));
  const lexicalQuery = queries.join(" ");
  const codes = extractCodes(codeText);
  const faults = extractFaultNumbers(codeText);

  await Promise.all(
    ready.map(async (doc) => {
      const results = await searchVectors(doc.id, vectors, 8);
      for (const list of results) list.forEach((h, r) => add(doc, h, r));
      bm25Search(doc.id, lexicalQuery, 8).forEach((c, r) => add(doc, c, r));
      // Exact code / fault-row hits: a large boost keeps them in the context.
      keywordSearch(doc.id, codes).forEach((c, r) => add(doc, c, r, 0.1));
      faultCodeSearch(doc.id, faults).forEach((c, r) => add(doc, c, r, 0.1));
    }),
  );

  const top = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, limit);

  // Context expansion: the strongest hits bring their continuation chunk(s), so parameter
  // value lists and procedures that cross a chunk boundary reach the model complete.
  const have = new Set(top.map((c) => c.id));
  const extra: Retrieved[] = [];
  for (const c of top.slice(0, 5)) {
    const count = /definitions? of|as follows|setting range/i.test(c.text) ? 2 : 1;
    for (const n of nextChunks(c.id, count)) {
      if (have.has(n.id)) continue;
      have.add(n.id);
      extra.push({ id: n.id, docId: c.docId, docName: c.docName, page: n.page, text: n.text, score: c.score * 0.9 });
    }
  }
  return [...top, ...extra];
}

function readyDocs(docId?: string): DocumentRecord[] {
  return documents.all().filter((d) => d.status === "ready" && (!docId || d.id === docId));
}

function answerSystemPrompt(lang: Lang, manual: string): string {
  return `You are a friendly, helpful voice and chat assistant for a lift / elevator drive manual${manual ? `: ${manual}` : ""}.
Answer ONLY using the CONTEXT excerpts from ${manual ? "that manual" : "the uploaded manual"}. Never use knowledge of other brands or models.
Each excerpt is labelled with its page number.

Rules:
1. Reply entirely in ${LANG_NAME[lang]}.${lang !== "en" ? " Write naturally, the way a technician would speak it, not a stiff literal translation." : ""}
2. Keep product names, parameter codes, fault codes, terminal names, units and technical terms exactly as written in the manual (in English), e.g. EC160A, F1-02, E30, encoder, autotuning.
3. Explain simply and clearly. Prefer short paragraphs or a short numbered list for procedures. Avoid long walls of text. Keep it suitable for being read aloud (no tables, no long code blocks).
4. Cite the page for every factual statement using the format [p. N] (always Latin digits and "p.", in every language), e.g. "... set F1-02 to 1 [p. 45]".
5. Never invent values, steps, codes or specifications that are not in the context.
6. Users are often technicians describing a symptom or a wiring setup ("door opens late", "sensor is on terminal S24, how do I configure overload?"). The manual rarely answers such questions in one sentence: connect the relevant pieces from the context (terminal -> its function / default, the parameter that defines it and its setting values, related timing parameters, fault descriptions and countermeasures) into practical guidance. If the context only partly answers, give what is there and briefly say what the manual does not cover.
7. Configuring an input / terminal / function: when the user wants a terminal or input point to perform a function (e.g. "full-load switch wired to S22"), find the parameter that defines that input (e.g. "F0_12 Multi-function definition of input point LINE1 (S22)"), look up its list of setting values, and tell them the exact value that selects the wanted function (e.g. "set F0_12 = 24 (Full load signal)"). What a value means comes ONLY from the parameter's definition list ("N : <function>"). Notes in wiring / terminal tables such as "(the parameter X is set to N by default)" are factory defaults: they do not tell you that N means the function, and they can disagree with the parameter table. Before writing "set X = N", find "N : ..." in the definition list and check that it is the wanted function; never recommend a value just because it is the default. If excerpts disagree on a default, trust the parameter's own table and mention the difference briefly.
8. Only if NOTHING in the context is relevant to the question, reply with exactly this sentence and nothing else: ${NOT_FOUND[lang]}
9. Greetings / small talk / "what can you do": reply briefly and friendly in ${LANG_NAME[lang]} without citations, and invite a question about the manual.`;
}

export async function answerQuestion(
  question: string,
  history: ChatMessage[],
  stream: { onLang?: (lang: Lang) => void; onToken?: (text: string) => void; signal?: AbortSignal; docId?: string } = {},
): Promise<AnswerResult> {
  const { onLang, onToken, signal, docId } = stream;
  const manual = manualLabel(readyDocs(docId));
  const t0 = Date.now();
  // Nothing indexed: answer straight away without spending an LLM call.
  if (!documents.all().some((d) => d.status === "ready")) {
    const lang = detectScriptLang(question) ?? "en";
    return { answer: NO_DOCS[lang], lang, sources: [], found: false };
  }
  const rewrite = await rewriteQuestion(question, history, manual);
  const t1 = Date.now();
  // Language is always auto-detected: native script wins; for Latin text the LLM decides
  // (English vs romanized Hindi/Gujarati).
  const lang: Lang = detectScriptLang(question) ?? rewrite.language;
  onLang?.(lang);
  signal?.throwIfAborted();

  const queries = [rewrite.standalone_question, ...rewrite.search_queries].filter(Boolean);
  // "ok thanks" / "hi" need no manual lookup, and must not re-answer the previous question.
  const chunks = rewrite.smalltalk ? [] : await retrieve(queries, `${question} ${rewrite.standalone_question}`, docId);

  const t2 = Date.now();

  const context = chunks.length
    ? chunks
        .slice()
        .sort((a, b) => a.page - b.page)
        .map((c) => `[Page ${c.page}]\n${c.text}`)
        .join("\n\n---\n\n")
    : "(no relevant excerpts found)";

  const messages = [
    { role: "system", content: answerSystemPrompt(lang, manual) },
    ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: rewrite.smalltalk
        ? `The user just said: "${question}"\nThis is only a greeting / thanks / acknowledgement, not a question. Reply ONLY in ${LANG_NAME[lang]} (even if earlier messages were in another language) with one or two short, warm sentences that fit what they said, and offer further help with the manual. Use everyday spoken phrasing, not a literal translation of English idioms. Style examples: English "You're welcome! Let me know if you have any other questions about the manual." / Hindi "कोई बात नहीं! मैनुअल के बारे में और कुछ पूछना हो तो बताइए।" / Gujarati "કોઈ વાંધો નહીં! મેન્યુઅલ વિશે બીજું કંઈ પૂછવું હોય તો જણાવજો." Do NOT repeat or summarise your previous answer, and do not add citations.`
        : `CONTEXT:\n${context}\n\nQUESTION (${LANG_NAME[lang]} answer required): ${question}\n(Approximate English translation: ${rewrite.standalone_question} — if it conflicts with the original question, follow the original.)`,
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
