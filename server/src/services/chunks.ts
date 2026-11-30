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
