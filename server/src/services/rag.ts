// Multilingual, document-grounded answering.
//
// Pipeline: detect language -> rewrite follow-up into standalone English search
// queries (the manual is English) -> hybrid retrieval (Pinecone vectors + exact
// code matching) -> grounded answer in the user's language with page citations.
import { documents, type ChatMessage, type ChatSource, type DocumentRecord, type Lang } from "../store.js";
import { getEmbeddings, searchVectors } from "./vector.js";
import { bm25Search, extractCodes, extractFaultNumbers, faultCodeSearch, faultRows, keywordSearch, loadChunks, nextChunks } from "./chunks.js";
import { chatModel, invokeJson } from "./llm.js";
import { groupOf, groups } from "./groups.js";
import { detectScriptLang, LANG_NAME, NOT_FOUND, NO_DOCS } from "./language.js";
import { exactLines, isGlobalDrawing, manualRows, pageLabel, relatedLines } from "./sidecar.js";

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
  /** From a wiring drawing attached to the chosen manual (cited as [d. N], not [p. N]). */
  drawing?: boolean;
}

interface Rewrite {
  language: Lang;
  standalone_question: string;
  search_queries: string[];
  /** Latest message is conversation (greeting, thanks, "how are you", off-topic...), not a question about the equipment. */
  smalltalk?: boolean;
  /** A problem report with nothing specific to look up ("lift not working"): ask for the detail, not "not found". */
  vague?: boolean;
}

function historyText(history: ChatMessage[]): string {
  return history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 600)}`)
    .join("\n");
}

/** "INVT EC160A" style label for prompts: which manual(s) this conversation is about. */
function manualLabel(docs: DocumentRecord[]): string {
  const names = docs.map((d) => d.company || d.name).join(", ");
  const group = docs.length > 1 ? groupOf(docs[0].id) : undefined;
  const oneCategory = group && docs.every((d) => group.manuals.some((m) => m.id === d.id));
  return oneCategory ? `${group.name} (documents: ${names})` : names;
}

export async function rewriteQuestion(question: string, history: ChatMessage[], manual = ""): Promise<Rewrite> {
  const system = `You prepare search queries for an English technical manual (a lift / elevator controller or lift inverter manual${manual ? `: ${manual}` : ""}).${manual ? ` The user has already chosen this manual; every question is about it.` : ""}
Given the conversation and the latest user message (which may be English, Hindi, Gujarati, romanized Hindi/Gujarati, or mixed), return JSON:
{"language":"en"|"hi"|"gu","smalltalk":boolean,"vague":boolean,"standalone_question":string,"search_queries":[string,string,string]}
- vague: true when the message (with the conversation) reports a problem but names nothing specific to look up: no fault / error code, terminal, parameter, component or concrete symptom (e.g. "lift not working", "lift kharab hai", "problem aa rahi hai", "error aa raha hai", "lift band ho gayi"). false when it names a code, part or specific symptom ("E30", "door opens late", "brake not opening", "lift stops between floors"), and false for smalltalk.
- smalltalk: true when the latest message is conversation rather than a request for information about the lift / its equipment / the manual: a greeting, thanks, acknowledgement or goodbye (e.g. "ok", "okay thanks", "got it", "theek hai", "ठीक है, धन्यवाद", "સારું, આભાર", "bye"), "how are you", "who are you", "what can you do", a feeling or remark ("I'm tired", "kitna time lagega yaar"), praise or a complaint about the assistant, or an off-topic question (weather, cricket, news, general knowledge), typos included. Then set standalone_question to the message itself and search_queries to []. Do NOT turn such a message back into the previous question. Words like "ok", "okay", "thanks", "hi", "bye" (and their typos) are not language evidence: for them use the language of the user's earlier messages, or "en" if there are none. false for anything that asks about the lift, its faults, parameters, wiring or procedures, including follow-ups and frustrated reports ("ok, and what about E30?", "lift is not working", "that didn't fix it", "still same problem"). A message that mixes a feeling with a lift problem is NOT smalltalk ("yaar thak gaya, subah se lift kharab hai" = the lift has been faulty since morning).
- language: the language the user is writing in. Romanized Hindi (e.g. "ye kaise kaam karta hai") => "hi". Romanized Gujarati (e.g. "aa kevi rite kaam kare che") => "gu". Plain English => "en".
- standalone_question: the latest question translated to English and made self-contained using the conversation (resolve "it", "this", "that fault", "next step", etc.). Translate faithfully: keep every negation and the exact behaviour the user wants (e.g. "દરવાજો બંધ ન થાય અને lift ચાલુ રહે" = "the door does not close and the lift keeps running"; "ब्रेक न खुले" = "the brake does not open" — never flip or drop a negation).
- search_queries: 3 diverse English keyword-style queries for retrieving relevant manual sections. Keep codes, terminal names, parameter / function codes and fault / alarm codes exactly (e.g. "E30", "F1-02", "S24", "L01", "OC1", "Er7"). Use the manual's likely terminology (e.g. "motor parameter auto-tuning", "fault code 42", "encoder wiring", "door open delay time", "multi-function input overload signal", "brake release delay"). For wiring questions keep wire labels and terminal block names exactly (e.g. "TB3 terminal 7 DOF level reed", "relay card terminal BR0", "brake contactor coil BR2").
- When the user describes a symptom (door opens late, lift stops, overload not detected...), at least one query should name the settings / parameters / input functions that control that behaviour, not just restate the symptom.
- The message may be a speech transcript where codes are spelled out as words in any script, e.g. "ઈ થ્રી ઝીરો" / "ई थ्री ज़ीरो" / "E three zero" = "E30", "ઈસી વન સિક્સ ઝીરો એ" = "EC160A", "एफ वन डैश ज़ीरो टू" = "F1-02". Always write such codes in their exact compact form in standalone_question and search_queries.`;
  try {
    const r = await invokeJson<Rewrite>(
      system,
      `Conversation so far:\n${historyText(history) || "(none)"}\n\nLatest user message: ${question}`,
    );
    if (!["en", "hi", "gu"].includes(r.language)) r.language = "en";
    r.smalltalk = r.smalltalk === true;
    r.vague = r.vague === true && !r.smalltalk;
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
export async function retrieve(queries: string[], codeText: string, docId?: string, limit = 12, onlyDrawing?: string): Promise<Retrieved[]> {
  // With a chosen manual only its namespace and its own drawings are searched, so companies never mix.
  const named = onlyDrawing ? documents.get(onlyDrawing) : undefined;
  const drawings = named ? [named] : drawingsOf(docId);
  const isDrawing = new Set(drawings.map((d) => d.id));
  const ready = onlyDrawing ? drawings : [...readyDocs(docId).filter((d) => !isDrawing.has(d.id)), ...drawings];
  if (!ready.length) return [];
  const K = 60;
  const byId = new Map<string, Retrieved>();
  const add = (doc: DocumentRecord, c: { id: string; page: number; text: string }, rank: number, boost = 0) => {
    const s = 1 / (K + rank) + boost;
    const prev = byId.get(c.id);
    if (prev) prev.score += s;
    else byId.set(c.id, { id: c.id, docId: doc.id, docName: doc.company || doc.name, page: c.page, text: c.text, score: s, drawing: isDrawing.has(doc.id) });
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

  // The manual keeps its full share and the drawing gets slots of its own. Ranked together, a
  // drawing (a few dozen sections, so every search returns most of them) would push manual
  // pages out even on questions that have nothing to do with wiring.
  const ranked = [...byId.values()].sort((a, b) => b.score - a.score);
  const manualTop = ranked.filter((c) => !c.drawing).slice(0, limit);
  // Each drawing gets its own slots, so one panel's drawing never crowds out another's.
  // A panel named in the question has the context to itself.
  const top = [...manualTop, ...drawings.flatMap((d) => ranked.filter((c) => c.docId === d.id).slice(0, named ? limit : 5))];

  // Context expansion: the strongest hits bring their continuation chunk(s), so parameter
  // value lists and procedures that cross a chunk boundary reach the model complete.
  const have = new Set(top.map((c) => c.id));
  const extra: Retrieved[] = [];
  for (const c of manualTop.slice(0, 5)) {
    const count = /definitions? of|as follows|setting range/i.test(c.text) ? 2 : 1;
    for (const n of nextChunks(c.id, count)) {
      if (have.has(n.id)) continue;
      have.add(n.id);
      extra.push({ id: n.id, docId: c.docId, docName: c.docName, page: n.page, text: n.text, score: c.score * 0.9, drawing: c.drawing });
    }
  }
  return [...top, ...extra];
}

/** Manuals searched for a chat: every manual in the chosen one's category (all ready documents when none is chosen). */
function readyDocs(docId?: string): DocumentRecord[] {
  if (!docId) return documents.all().filter((d) => d.status === "ready");
  return groupOf(docId)?.manuals ?? documents.all().filter((d) => d.status === "ready" && d.id === docId);
}

const PANEL_GENERIC = new Set("wiring diagram drawing auto door panel lift elevator manual controller inverter base the and for".split(" "));
const panelWords = (s: string) => (s.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) || []).filter((w) => !PANEL_GENERIC.has(w));

/**
 * The global drawing a question names by a word of its own ("HEER" for "HEER G+9 Auto Door
 * Wiring Diagram"): a word no other ready document's name contains, so "INVT" never counts.
 */
function namedDrawing(text: string): DocumentRecord | undefined {
  const all = documents.all().filter((d) => d.status === "ready");
  const said = new Set(panelWords(text));
  return all
    .filter((d) => isGlobalDrawing(d))
    .find((d) => panelWords(d.company).some((w) => said.has(w) && !all.some((o) => o.id !== d.id && panelWords(o.company).includes(w))));
}

/** Wiring drawings answered together with the chosen manual (all attached drawings when none is chosen). */
function drawingsOf(docId?: string): DocumentRecord[] {
  const all = documents.all();
  // The drawings of the chosen manual's category (sidecar-attached ones included).
  const own = docId ? (groupOf(docId, all)?.drawings ?? []) : groups(all).flatMap((g) => g.drawings);
  // Drawings with no manual of their own are answered in every chat, except where the chosen
  // manual has its own drawing: there an unnamed question is about that panel, and another
  // panel's wiring would contradict it. Named ("HEER panel ...") they are always used.
  return own.length && docId ? own : [...own, ...all.filter((d) => d.status === "ready" && isGlobalDrawing(d))];
}

function answerSystemPrompt(lang: Lang, manual: string, withDrawing = false, drawingNames: string[] = []): string {
  return `You are a friendly, helpful voice and chat assistant for a lift / elevator drive manual${manual ? `: ${manual}` : ""}.
Talk like an experienced, patient senior technician helping a colleague: natural and human, never stiff or robotic.
Answer ONLY using the CONTEXT excerpts from ${manual ? "that manual" : "the uploaded manual"}. Never use knowledge of other brands or models.
Each excerpt is labelled with its page number.${
    withDrawing
      ? `
The context has two kinds of source: excerpts labelled [Page N] are from the manual, excerpts labelled [Drawing page N] are from a panel's wiring drawing. Use both together: the drawing tells which wire / terminal / relay / contactor is connected where in this panel; the manual tells what a controller terminal or parameter does, its settings, and fault causes. A good answer usually joins them (e.g. the drawing shows the switch on input S14, the manual says how S14 is defined and which fault appears when it fails). Manual pages and drawing pages are numbered separately: cite manual pages as [p. N] and drawing pages as [d. N], and never mix the two up.
The manual describes each terminal's FACTORY DEFAULT function; a panel may wire something else to a multi-function input. When the drawing wires a signal to a terminal whose default function in the manual is different (e.g. the drawing puts the fire switch on an input the manual lists as motor thermal protection by default), say both facts plainly and state that in this panel the input is used for the drawing's signal, so its function parameter must be set to match; do not describe the drawing's signal with the manual's default function. A parameter note such as "(the parameter F1_23 is set to 43 by default)" belongs ONLY to the terminal whose row it is in: take it from the EXACT ROWS for that terminal, never from a neighbouring row.${
          drawingNames.length > 1
            ? `
Several wiring drawings are available, each for a DIFFERENT panel: ${drawingNames.join("; ")}. Each drawing excerpt names its drawing in its label. Never combine connections from two drawings into one answer path, and never apply one panel's wiring to another. Always name the drawing a wiring fact comes from. If the question does not say which panel and the drawings give different answers, give each drawing's answer separately, labelled with its drawing name.`
            : ""
        }`
      : ""
  }

Rules:
1. Reply entirely in ${LANG_NAME[lang]}.${lang !== "en" ? " Write naturally, the way a technician would speak it, not a stiff literal translation." : ""}
2. Keep product names, parameter codes, fault codes, terminal names, units and technical terms exactly as written in the manual (in English), e.g. EC160A, F1-02, E30, encoder, autotuning.
3. Explain simply and clearly. Prefer short paragraphs or a short numbered list for procedures. Avoid long walls of text. Keep it suitable for being read aloud (no tables, no long code blocks).
4. Cite the page for every factual statement using the format [p. N] (always Latin digits and "p.", in every language), e.g. "... set F1-02 to 1 [p. 45]".${withDrawing ? ' For a fact from a [Drawing page N] excerpt write [d. N] instead, e.g. "USL is wired to input S14 [d. 2]".' : ""}
5. Never invent values, steps, codes or specifications that are not in the context. The codes and values written in these rules (F1-02, F0_12, S22, 24, E30 ...) are only illustrations of the format: never give one of them as an answer unless the context itself states it for the terminal or function the user asked about. If the context shows what a terminal does but no parameter for it, say that and do not make up a parameter.
6. Users are often technicians describing a symptom or a wiring setup ("door opens late", "sensor is on terminal S24, how do I configure overload?"). The manual rarely answers such questions in one sentence: connect the relevant pieces from the context (terminal -> its function / default, the parameter that defines it and its setting values, related timing parameters, fault descriptions and countermeasures) into practical guidance. If the context only partly answers, give what is there and briefly say what the manual does not cover.
7. Configuring an input / terminal / function: when the user wants a terminal or input point to perform a function (e.g. "full-load switch wired to S22"), find the parameter that defines that input (e.g. "F0_12 Multi-function definition of input point LINE1 (S22)"), look up its list of setting values, and tell them the exact value that selects the wanted function (e.g. "set F0_12 = 24 (Full load signal)"). What a value means comes ONLY from the parameter's definition list ("N : <function>"). Notes in wiring / terminal tables such as "(the parameter X is set to N by default)" are factory defaults: they do not tell you that N means the function, and they can disagree with the parameter table. Before writing "set X = N", find "N : ..." in the definition list and check that it is the wanted function; never recommend a value just because it is the default. If excerpts disagree on a default, trust the parameter's own table and mention the difference briefly.
8. Wiring diagram pages list each component's terminals with the wire label on each terminal. Two terminals carrying the same wire label are connected. To trace a wire or a circuit, follow the same label from one component to the next across excerpts (e.g. brake supply: relay contact BR0 -> BR1 -> BR2 -> brake contactor coil), and name every terminal on the way (block, terminal number, label). Only state connections that the excerpts show; if a link is not shown, say so.
9. If the question is clear and specific but NOTHING in the context answers it, start your reply with exactly this sentence: ${NOT_FOUND[lang]} (A vague problem report such as "lift not working" or "lift kharab hai" is NOT this case: follow rule 12 and never use that sentence for it.)
   Then guide them in the right direction in one or two short sentences, without inventing any technical fact: if the context has something closely related, name it and offer it (with its citation); if the question is too vague, ask for the one detail that would help (the fault code on the controller display, which terminal or signal, when it happens); if it may be in a different manual, suggest choosing that manual or "All manuals"; otherwise suggest the manufacturer's support or a senior technician.
10. Greetings / small talk / "what can you do": reply briefly and friendly in ${LANG_NAME[lang]} without citations, and invite a question about the manual.
11. Read the user's tone and experience from their message and the conversation, and adapt: frustrated, tired, worried or in a hurry (exclamation marks, "jaldi", "customer is angry", "since morning") -> stay calm, first acknowledge it in a few words of your own ("Okay, let's sort this out quickly" / "चिंता मत करो, जल्दी देखते हैं" / "ચિંતા ન કરો, ઝડપથી જોઈએ"), then go straight to the first concrete step, safety first where it matters; confused or new -> simpler words, one step at a time; expert and terse -> short and technical, skip the basics; casual -> relaxed and friendly. Never lecture, never repeat the question back.
12. If the question is too vague to answer well (e.g. "lift not working", "error aa rahi hai"), do not guess and do not use the "couldn't find" sentence: ask one short question for the missing detail (usually the fault code shown on the display) and, if the context gives one, mention the most likely place to start.`;
}

/** Added to the system prompt in a live voice call, where the answer is heard, not read. */
const SPOKEN_RULES = `

VOICE CALL: this answer is read aloud to a technician on site, so it overrides the formatting and length rules above (including rules 3, 6 and 11): even an urgent or detailed answer stays this short.
- Lead with the answer itself (the value, the meaning, the first step). Keep it to 1-3 short spoken sentences, about 40 words at most; the user can ask for more.
- No lists, tables, headings, bold or other markdown. Write numbers and codes as they should be said ("E30", "set F1 to 5").
- For a long procedure give the first two or three steps, then ask whether to continue.
- Still put page citations like [p. 12] at the end of the sentence they support; they are shown on screen and not spoken.
`;

export async function answerQuestion(
  question: string,
  history: ChatMessage[],
  stream: {
    onLang?: (lang: Lang) => void;
    onToken?: (text: string) => void;
    signal?: AbortSignal;
    docId?: string;
    lang?: Lang;
    /** The answer is read aloud in a live call: short, plain sentences. */
    spoken?: boolean;
  } = {},
): Promise<AnswerResult> {
  const { onLang, onToken, signal, docId } = stream;
  const attached = new Set(drawingsOf(docId).map((d) => d.id));
  let focus: DocumentRecord | undefined;
  const withDrawing = attached.size > 0;
  const drawingNames = drawingsOf(docId).map((d) => d.company || d.name);
  const manual = manualLabel(readyDocs(docId).filter((d) => !attached.has(d.id)));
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
  // A language chosen in the UI overrides detection.
  const lang: Lang = stream.lang ?? detectScriptLang(question) ?? rewrite.language;
  onLang?.(lang);
  signal?.throwIfAborted();

  const queries = [rewrite.standalone_question, ...rewrite.search_queries].filter(Boolean);
  // "ok thanks" / "hi" need no manual lookup, and must not re-answer the previous question.
  // A question that names another panel ("HEER panel ma DOF ...") is answered from that panel's
  // drawing alone: the chosen manual and other drawings describe different equipment.
  focus = namedDrawing(`${question} ${rewrite.standalone_question} ${historyText(history.slice(-2))}`);
  if (focus) drawingNames.splice(0, drawingNames.length, focus.company || focus.name);
  const drawingMode = withDrawing || !!focus;
  const chunks = rewrite.smalltalk ? [] : await retrieve(queries, `${question} ${rewrite.standalone_question}`, docId, 12, focus?.id);

  const hopRows: string[] = [];
  // Second hop, drawing -> manual: the drawing rows that answer the question name controller
  // terminals the user never typed ("USL" is wired to "S14"). Fetch what the manual says about
  // those terminals too, otherwise the answer has the wiring but not the terminal's function.
  if (withDrawing && chunks.length) {
    const fromDrawing = chunks.filter((c) => c.drawing);
    const rows = exactLines(`${question} ${rewrite.standalone_question}`, fromDrawing);
    // No label in the question ("motor contactor feedback"): go by the rows that share its words.
    if (!rows.length) {
      rows.push(...relatedLines(rewrite.standalone_question, fromDrawing));
      hopRows.push(...rows);
    }
    const asked = new Set(extractCodes(`${question} ${rewrite.standalone_question}`));
    const hop = extractCodes(rows.join("\n").replace(/\[[^\]]*\]/g, " ")).filter((c) => !asked.has(c) && /^(S|Y|DC|L|T|X|AI|AO)\d+$/.test(c));
    const have = new Set(chunks.map((c) => c.id));
    for (const doc of focus ? [] : readyDocs(docId).filter((d) => !attached.has(d.id))) {
      const rows = manualRows([...new Set([...hop, ...asked])].slice(0, 6), loadChunks(doc.id));
      for (const r of rows) {
        // Said outright, because a model asked "which parameter?" otherwise borrows the neighbouring row's.
        const none = /parameter|F\d[_-]\d/i.test(r.row) ? "" : ` (the manual's row for ${r.code} names NO parameter; any parameter in a nearby excerpt belongs to another terminal)`;
        hopRows.push(`[Page ${r.chunk.page}, manual terminal table] ${r.code}: ${r.row}${none}`);
      }
      // The chunk a row came from joins the context, so the page can be cited and opened.
      const extra = rows.length ? rows.map((r) => r.chunk) : keywordSearch(doc.id, hop.slice(0, 4), 4);
      for (const c of extra) {
        if (have.has(c.id)) continue;
        have.add(c.id);
        chunks.push({ id: c.id, docId: doc.id, docName: doc.company || doc.name, page: c.page, text: c.text, score: 0.01 });
      }
    }
  }

  const t2 = Date.now();

  const context = chunks.length
    ? chunks
        .slice()
        .sort((a, b) => Number(!!a.drawing) - Number(!!b.drawing) || a.page - b.page)
        .map((c) => `[${pageLabel(c)}]\n${c.text}`)
        .join("\n\n---\n\n")
    : "(no relevant excerpts found)";
  // Wiring diagrams: the rows that name the asked terminal / wire, pulled out of the excerpts.
  const exact = [...exactLines(`${question} ${rewrite.standalone_question}`, chunks), ...hopRows];
  const exactBlock = exact.length
    ? `EXACT ROWS naming the terminals / wire labels in the question (copied from the excerpts above; these rows are the authority: read terminal numbers, functions and parameters from them, never by counting positions in a list or from a neighbouring row of an excerpt):\n${exact.join("\n")}\n\n`
    : "";
  // Fault codes: the asked fault's own table row, so a neighbouring row on another page is not read instead.
  const faults = faultRows(extractFaultNumbers(`${question} ${rewrite.standalone_question}`), chunks.filter((c) => !c.drawing));
  const faultBlock = faults.length
    ? `FAULT TABLE ROWS for the fault code(s) in the question (copied from the excerpts above; these rows are the authority for what the fault means, its causes and countermeasures; every other row in the fault-table excerpts is a DIFFERENT fault). The table lists faults by number: the user's "E${faults[0].fault}", "Er${faults[0].fault}", "Err ${faults[0].fault}", "error ${faults[0].fault}" or "fault ${faults[0].fault}" all mean fault ${faults[0].fault} below, so answer from it:\n${faults.map((f) => `[Page ${f.page}] Fault ${f.fault}: ${f.row}`).join("\n")}\n\n`
    : "";

  const messages = [
    { role: "system", content: answerSystemPrompt(lang, focus ? `${focus.company} (wiring drawing only)` : manual, drawingMode, drawingNames) + (stream.spoken ? SPOKEN_RULES : "") },
    ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: rewrite.smalltalk
        ? `The user just said: "${question}"\nThis is conversation, not a question about the manual. Reply ONLY in ${LANG_NAME[lang]} (even if earlier messages were in another language), like a friendly, experienced colleague on the phone, in one or two short sentences:
- Respond to what they actually said and match their tone: warm to a greeting, brief to "ok" / "thanks", calm and understanding if they sound tired or frustrated, light if they joke.
- "Who are you" / "what can you do": say you help with ${manual || "the lift manual"}: fault codes, parameters, wiring and step-by-step procedures, in English, Hindi or Gujarati, by voice or text, and give one short example question.
- Off-topic (weather, cricket, news, general knowledge...): do not answer it; say kindly that you can only help with the lift manual, and invite a question.
- Otherwise offer further help with the manual.
Use everyday spoken phrasing, not a literal translation of English idioms. Style examples: English "You're welcome! Let me know if you have any other questions about the manual." / Hindi "कोई बात नहीं! मैनुअल के बारे में और कुछ पूछना हो तो बताइए।" / Gujarati "કોઈ વાંધો નહીં! મેન્યુઅલ વિશે બીજું કંઈ પૂછવું હોય તો જણાવજો." Do NOT repeat or summarise your previous answer, and do not add citations.`
        : `CONTEXT:\n${context}\n\n${exactBlock}${faultBlock}QUESTION (${LANG_NAME[lang]} answer required): ${question}\n(Approximate English translation: ${rewrite.standalone_question} — if it conflicts with the original question, follow the original.)${
            rewrite.vague
              ? `\nNOTE: this is a vague problem report with nothing specific to look up. Follow rule 12: acknowledge their situation in a few words if they sound stressed, then ask the one detail you need (usually the fault code on the controller display). Do NOT say that you couldn't find the information.`
              : ""
          }${stream.spoken ? `\nVOICE CALL: answer in 1-3 short spoken sentences, at most 40 words in total, no list. Give the meaning or the first step; the user will ask for more.` : ""}`,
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
  // "[p. 12, 14]" = manual pages, "[d. 3]" = pages of the attached wiring drawing.
  const citedPages = (re: RegExp) =>
    new Set([...answer.matchAll(re)].flatMap((m) => m[1].split(/\s*[,\-–]\s*/).map(Number)));
  const cited = {
    p: citedPages(/\[p(?:age)?\.?\s*(\d+(?:\s*[,\-–]\s*\d+)*)/gi),
    d: citedPages(/\[d(?:rawing)?\.?\s*(\d+(?:\s*[,\-–]\s*\d+)*)/gi),
  };

  let sources: ChatSource[] = [];
  // Cited pages count even when not found: rule 9 may point to a related section.
  if (cited.p.size + cited.d.size) {
    // One source per cited page, with the best-matching snippet for that page.
    const seen = new Set<string>();
    for (const c of chunks) {
      const kind = c.drawing ? "d" : "p";
      // Two drawings can both have a cited page N; keep one source per drawing.
      const key = `${kind}${c.page}${c.drawing ? c.docId : ""}`;
      if (cited[kind].has(c.page) && !seen.has(key)) {
        seen.add(key);
        sources.push({ docId: c.docId, docName: c.docName, page: c.page, snippet: c.text.slice(0, 280), score: c.score, drawing: c.drawing || undefined });
      }
    }
    sources.sort((a, b) => Number(!!a.drawing) - Number(!!b.drawing) || a.page - b.page);
  }

  return { answer, lang, sources, found };
}
