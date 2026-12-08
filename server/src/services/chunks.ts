// Local copy of each document's chunks. Used for exact keyword matching of
// fault codes / parameter codes (embeddings are weak at short codes like "E30").
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";

export interface StoredChunk {
  id: string;
  docId: string;
  page: number;
  text: string;
}

const dir = path.join(config.dataDir, "chunks");
fs.mkdirSync(dir, { recursive: true });
const cache = new Map<string, StoredChunk[]>();

export function saveChunks(docId: string, chunks: StoredChunk[]) {
  cache.set(docId, chunks);
  bm25Cache.delete(docId);
  fs.writeFileSync(path.join(dir, `${docId}.json`), JSON.stringify(chunks));
}

export function loadChunks(docId: string): StoredChunk[] {
  if (cache.has(docId)) return cache.get(docId)!;
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, `${docId}.json`), "utf8")) as StoredChunk[];
    cache.set(docId, c);
    return c;
  } catch {
    return [];
  }
}

export function deleteChunks(docId: string) {
  cache.delete(docId);
  bm25Cache.delete(docId);
  fs.rmSync(path.join(dir, `${docId}.json`), { force: true });
}

/** Code-like tokens: E30, Er33, F1-02, P0.01, F5.12, ERR07 ... */
export function extractCodes(text: string): string[] {
  const re = /\b([A-Za-z]{1,4})[\s-]?(\d{1,3}(?:[.\-]\d{1,3})?)\b/g;
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const prefix = m[1];
    // skip ordinary words followed by numbers ("page 12", "step 3")
    if (/^(page|step|pin|no|and|the|of|to|in|on|at|for|is|by|with|from)$/i.test(prefix)) continue;
    if (prefix.length > 1 || /^[A-Z]$/.test(prefix)) out.add(`${prefix}${m[2]}`.toUpperCase());
  }
  return [...out].slice(0, 6);
}

/** Exact-match search for code tokens; tolerant of "E30" vs "E 30" vs "E-30". */
export function keywordSearch(docId: string, codes: string[], limit = 4): StoredChunk[] {
  if (!codes.length) return [];
  const chunks = loadChunks(docId);
  const patterns = codes.map((c) => {
    const [, p, n] = c.match(/^([A-Z]+)(.+)$/) || [];
    if (!p) return new RegExp(`\\b${c}\\b`, "i");
    const num = n.replace(/[.\-]/g, "[.\\-]");
    return new RegExp(`\\b${p}[\\s\\-]?0*${num.replace(/^0+/, "")}\\b`, "i");
  });
  const scored = chunks
    .map((c) => ({ c, hits: patterns.reduce((s, re) => s + (re.test(c.text) ? 1 : 0), 0) }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored.slice(0, limit).map((x) => x.c);
}

// ---------------------------------------------------------------------------
// Lexical (BM25) search. Embeddings blur exact manual terminology ("door open
// delay", "overload", "S24"), so we run a keyword ranking alongside the vectors.

const STOP = new Set(
  "a an the and or of to in on at for is are be by with from as it its this that these those what which how when why where who do does did can could should would will shall may might must not no yes if then than there their them they we you your our i me my he she his her was were been being has have had into out up down over under about after before during while so such any all some each other only also just very more most use used using set elevator lift controller".split(" "),
);

const tokenize = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+(?:[_.][a-z0-9]+)*/g) || []).filter((t) => t.length > 1 && !STOP.has(t));

interface Bm25Index {
  docs: { tf: Map<string, number>; len: number }[];
  df: Map<string, number>;
  avgLen: number;
}
const bm25Cache = new Map<string, Bm25Index>();

function bm25Index(docId: string): Bm25Index {
  let idx = bm25Cache.get(docId);
  if (idx) return idx;
  const df = new Map<string, number>();
  const docs = loadChunks(docId).map((c) => {
    const tf = new Map<string, number>();
    const toks = tokenize(c.text);
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    return { tf, len: toks.length };
  });
  idx = { docs, df, avgLen: docs.reduce((s, d) => s + d.len, 0) / (docs.length || 1) };
  bm25Cache.set(docId, idx);
  return idx;
}

/** BM25 over the document's chunks. Adjacent query terms that appear as a phrase get a bonus. */
export function bm25Search(docId: string, query: string, limit = 8): StoredChunk[] {
  const chunks = loadChunks(docId);
  if (!chunks.length) return [];
  const { docs, df, avgLen } = bm25Index(docId);
  const terms = [...new Set(tokenize(query))];
  const N = docs.length, k1 = 1.2, b = 0.75;
  const bigrams = (() => {
    const t = tokenize(query);
    return [...new Set(t.slice(1).map((w, i) => `${t[i]} ${w}`))];
  })();
  const scored = docs.map((d, i) => {
    let s = 0;
    for (const t of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avgLen));
    }
    if (s > 0 && bigrams.length) {
      const text = tokenize(chunks[i].text).join(" ");
      for (const bg of bigrams) if (text.includes(bg)) s += 1.5;
    }
    return { i, s };
  });
  return scored
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => chunks[x.i]);
}

/**
 * Fault numbers ("error 42", "fault 42", "E42", "Err 42"). The manual's fault table lists
 * them as bare numbers ("42 Simultaneous actions of ..."), which neither embeddings nor the
 * code regex can match, so we look for that row inside fault-code table pages.
 */
export function extractFaultNumbers(text: string): string[] {
  const re = /\b(?:e|er|err|error|fault|alarm|code)\s*[-:#]?\s*(\d{1,3})\b/gi;
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.add(String(Number(m[1])));
  return [...out].slice(0, 4);
}

export function faultCodeSearch(docId: string, numbers: string[], limit = 3): StoredChunk[] {
  if (!numbers.length) return [];
  const rows = numbers.map((n) => new RegExp(`(?:^|\\s)0*${n}\\s+[A-Z][a-z]`));
  return loadChunks(docId)
    .filter((c) => /fault code/i.test(c.text) && rows.some((re) => re.test(c.text)))
    .slice(0, limit);
}

/**
 * The fault-table row for each asked fault number, cut from the chunks that hold it: from "30 Safety
 * circuit ..." up to the next row ("31 Door lock ..."). Fault tables are long, and a model reading
 * several of their pages at once can take a neighbouring row's description (fault 9 for fault 30).
 */
export function faultRows(numbers: string[], chunks: { page: number; text: string }[]): { fault: string; page: number; row: string }[] {
  const out: { fault: string; page: number; row: string }[] = [];
  for (const n of numbers) {
    const start = new RegExp(`(?:^|\\s)0*${n}\\s+(?=[A-Z][a-z])`);
    const next = new RegExp(`\\s0*${Number(n) + 1}\\s+[A-Z][a-z]`);
    for (const c of chunks) {
      if (!/fault code/i.test(c.text)) continue;
      const m = start.exec(c.text);
      if (!m) continue;
      let row = c.text.slice(m.index + m[0].length);
      const end = next.exec(row);
      row = row.slice(0, end ? end.index : 600).replace(/\s+/g, " ").trim();
      if (row && !out.some((o) => o.fault === n && o.row === row)) out.push({ fault: n, page: c.page, row });
    }
  }
  return out.slice(0, 4);
}

/**
 * The chunk(s) that follow a given chunk in the document. Parameter value lists
 * ("Definitions of F0_12 to F0_14: 2: ..., 25: Overload signal, ...") often run across
 * chunk and page boundaries, so the answer needs the continuation to see every option.
 */
export function nextChunks(chunkId: string, count = 1): StoredChunk[] {
  const m = chunkId.match(/^(.*)-(\d+)$/);
  if (!m) return [];
  const all = loadChunks(m[1]);
  const i = Number(m[2]);
  return all.slice(i + 1, i + 1 + count);
}
