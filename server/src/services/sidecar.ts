// Verified text transcriptions of drawings (wiring diagrams, panel layouts).
//
// pdf.js can only pull the scattered labels out of a drawing ("R Y BN 5 6 7 U VW M"): every
// wire and terminal connection is lost, so retrieval and answers on such pages are guesswork.
// A sidecar is a hand-checked Markdown file in server/knowledge/ named after the PDF
// ("INVT WIRING DAIGRAM.pdf" -> "INVT WIRING DAIGRAM.md"). It is split into pages with
// `<!-- page: N -->` markers; each marked page replaces that page's extracted text, so
// citations still point at the right page of the PDF. Pages without a marker keep pdf.js text.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const knowledgeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../knowledge");

const norm = (s: string) =>
  s
    .replace(/\.(pdf|md)$/i, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function readSidecar(pdfName: string): string | null {
  if (!fs.existsSync(knowledgeDir)) return null;
  const file = fs
    .readdirSync(knowledgeDir)
    .find((f) => f.toLowerCase().endsWith(".md") && norm(f) === norm(pdfName));
  return file ? fs.readFileSync(path.join(knowledgeDir, file), "utf8") : null;
}

/**
 * Name shown in the manual picker, from a `company: ...` line above the first page marker.
 * Drawings carry no cover page, and a controller's wiring diagram must not end up with the
 * same label as that controller's manual.
 */
export function sidecarCompany(pdfName: string): string | null {
  const preamble = readSidecar(pdfName)?.split(/<!--\s*page:/i)[0] ?? "";
  return preamble.match(/^company:\s*(.+)$/im)?.[1].trim().slice(0, 60) || null;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The manual a drawing belongs to, from a `manual: <company name of the manual>` line above
 * the first page marker (e.g. `manual: INVT EC160A`). Such a drawing is not offered as a
 * choice of its own: picking the manual searches the manual and its drawings together.
 * Resolved on every call, so it also works when the manual is uploaded after the drawing.
 */
export function attachedManual<T extends { id: string; name: string; company: string; status: string }>(
  doc: T,
  all: T[],
): T | undefined {
  const preamble = readSidecar(doc.name)?.split(/<!--\s*page:/i)[0] ?? "";
  const want = squash(preamble.match(/^manual:\s*(.+)$/im)?.[1] ?? "");
  if (!want) return undefined;
  return all.find((d) => d.id !== doc.id && d.status === "ready" && squash(d.company) === want);
}

/**
 * `manual: *` (or `manual: all`): a drawing with no manual of its own, answered in every chat
 * whichever manual is chosen, and never offered as a choice.
 */
export function isGlobalDrawing(doc: { name: string }): boolean {
  const preamble = readSidecar(doc.name)?.split(/<!--\s*page:/i)[0] ?? "";
  return /^manual:\s*(\*|all)\s*$/im.test(preamble);
}

/** Page number -> verified Markdown for that page, or null when the PDF has no sidecar. */
export function loadSidecar(pdfName: string): Map<number, string> | null {
  const md = readSidecar(pdfName);
  if (!md) return null;
  const pages = new Map<number, string>();
  const parts = md.split(/<!--\s*page:\s*(\d+)\s*-->/i);
  // parts = [preamble, "1", text1, "2", text2, ...]; the preamble is a note for editors only.
  for (let i = 1; i < parts.length; i += 2) {
    const text = parts[i + 1].trim();
    if (text) pages.set(Number(parts[i]), text);
  }
  return pages.size ? pages : null;
}

/**
 * Split one sidecar page at its `### ` sections so each component (one terminal block, one
 * relay, one card) stays whole in a single chunk. The page's `# ` title is repeated on every
 * chunk so "TB3" or "relay card" retrieval still knows which drawing the section is from.
 */
export function splitSidecarPage(text: string): string[] {
  const title = text.match(/^#\s+.+$/m)?.[0] ?? "";
  const sections = text.split(/\n(?=###\s)/).map((s) => s.trim()).filter(Boolean);
  return sections
    .filter((s) => s !== title) // a page with no intro text would leave a title-only chunk
    .map((s) => (title && !s.startsWith(title) ? `${title}\n${s}` : s));
}

/** Terms worth an exact line lookup: anything with a digit (C3, TB6-5, S14, L5-UP) and short ALL-CAPS labels (USL, DOF, BR+). */
function labelTokens(text: string): string[] {
  const skip = new Set(["NO", "NC", "AC", "DC", "TB", "OK", "EC", "PI", "LED", "LCD", "PDF", "VAC", "VDC"]);
  const out = new Set<string>();
  for (const w of text.match(/[A-Za-z0-9][A-Za-z0-9+\-/.]*/g) || []) {
    const t = w.replace(/[.\-/]+$/, "");
    // bare numbers only as 2-3 digit pin numbers ("pin 111"); single digits match every list
    if (/\d/.test(t) ? /[A-Za-z]/.test(t) || /^\d{2,3}$/.test(t) :/^[A-Z]{2,6}[+-]?$/.test(t) && !skip.has(t)) out.add(t);
  }
  return [...out].slice(0, 8);
}

/**
 * The terminal lines (from sidecar chunks) that name a label the user asked about, as
 * "[Page N, section] line". Small models misread long terminal lists (answering the
 * neighbouring row); handing them the matching rows on their own removes that error.
 */
export function exactLines(question: string, chunks: { page: number; text: string; drawing?: boolean; docName?: string }[], limit = 30): string[] {
  const res = labelTokens(question).map(
    (t) => new RegExp(`(?<![A-Za-z0-9])${t.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?![A-Za-z0-9])`, /[a-z]/.test(t) ? "i" : ""),
  );
  // "up call for floor 5" names no label; call rows carry "(... floor 5)" for exactly this.
  for (const m of question.matchAll(/\bfloor\s*(\d{1,2})\b/gi)) res.push(new RegExp(`floor ${m[1]}\\)`));
  if (!res.length) return [];
  const out = new Set<string>();
  for (const c of chunks) {
    if (!c.text.startsWith("# Page ")) continue; // sidecar chunks only
    const section = c.text.match(/^###\s+(.+)$/m)?.[1] ?? "";
    for (const line of c.text.split("\n")) {
      if (!/^\s*-\s/.test(line) || !res.some((re) => re.test(line))) continue;
      out.add(`[${pageLabel(c)}${section ? `, ${section}` : ""}] ${line.replace(/^\s*-\s*/, "")}`);
    }
  }
  return [...out].slice(0, limit);
}

/**
 * A terminal's own row from a manual's terminal table ("S14 Forced speed changing switch ...
 * NC input by default"). pdf.js gives such tables one cell per line and chunking cuts rows in
 * half, so a model reading the raw chunk pins the neighbouring row's remark on the terminal.
 * The row runs from the code at the start of a line to the next code with the same prefix.
 */
export function manualRows(
  codes: string[],
  chunks: { id: string; page: number; text: string }[],
  perCode = 2,
): { code: string; row: string; chunk: { id: string; page: number; text: string } }[] {
  const out: { code: string; row: string; chunk: { id: string; page: number; text: string } }[] = [];
  for (const code of codes) {
    const m = code.match(/^([A-Z]+)(\d+)$/);
    if (!m) continue;
    const start = new RegExp(`(?:^|\\n)[ \\t]*${m[1]}${m[2]}[ \\t]*(?=\\n|[ \\t]+[A-Za-z(])`, "g");
    const next = new RegExp(`\\n[ \\t]*${m[1]}\\d+[ \\t]*(?=\\n|[ \\t]+[A-Za-z(])`);
    const found: { row: string; chunk: { id: string; page: number; text: string }; complete: boolean }[] = [];
    chunks.forEach((c, i) => {
      for (const hit of c.text.matchAll(start)) {
        const rest = c.text.slice(hit.index + hit[0].length);
        const end = rest.search(next);
        let row = (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ").trim();
        // A row cut by a page break continues at the top of the next page, after the repeated
        // table header (chunks of one page overlap, so there the complete copy is used instead).
        const after = chunks[i + 1];
        if (end < 0 && after && after.page === c.page + 1) {
          const cont = after.text.search(next);
          if (cont > 0 && cont < 500) row += ` [continues on page ${after.page}, after the repeated table header:] ${after.text.slice(0, cont).replace(/\s+/g, " ").trim()}`;
        }
        // A real table row is short; long text means the code only opened a paragraph.
        if (row.length >= 8 && row.length <= 700) found.push({ row, chunk: c, complete: end >= 0 });
      }
    });
    // Rows cut off by the end of a chunk lose to the complete copy in the overlapping chunk.
    const seen = new Set<string>();
    for (const f of found.sort((a, b) => Number(b.complete) - Number(a.complete))) {
      if ([...seen].some((r) => r.startsWith(f.row) || f.row.startsWith(r))) continue;
      seen.add(f.row);
      out.push({ code, row: f.row, chunk: f.chunk });
      if (seen.size >= perCode) break;
    }
  }
  return out;
}

const RELATED_STOP = new Set(
  "what which where when does this that with from have will would should could about into onto wire wired wiring connect connected connection connects terminal terminals input inputs output outputs manual drawing panel according function default lift elevator inverter controller card board switch signal".split(" "),
);

/**
 * Drawing rows that share at least two meaningful words with the question. A question such as
 * "where is the motor contactor feedback wired?" names no label, so exactLines finds nothing;
 * these rows still lead to the terminal ("S4 = RF (motor contactor feedback ...)").
 */
export function relatedLines(question: string, chunks: { page: number; text: string; drawing?: boolean; docName?: string }[], limit = 5): string[] {
  const words = [...new Set((question.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !RELATED_STOP.has(w)))];
  if (words.length < 2) return [];
  const scored: { line: string; n: number }[] = [];
  for (const c of chunks) {
    if (!c.text.startsWith("# Page ")) continue;
    const section = c.text.match(/^###\s+(.+)$/m)?.[1] ?? "";
    for (const line of c.text.split("\n")) {
      if (!/^\s*-\s/.test(line)) continue;
      const low = line.toLowerCase();
      const n = words.filter((w) => low.includes(w)).length;
      if (n >= 2) scored.push({ n, line: `[${pageLabel(c)}${section ? `, ${section}` : ""}] ${line.replace(/^\s*-\s*/, "")}` });
    }
  }
  return [...new Set(scored.sort((a, b) => b.n - a.n).map((x) => x.line))].slice(0, limit);
}

/** "Page 45" for the manual, "Drawing page 2 (HEER G+9 Auto Door Wiring Diagram)" for a drawing. */
export function pageLabel(c: { page: number; drawing?: boolean; docName?: string }): string {
  return c.drawing ? `Drawing page ${c.page}${c.docName ? ` (${c.docName})` : ""}` : `Page ${c.page}`;
}
