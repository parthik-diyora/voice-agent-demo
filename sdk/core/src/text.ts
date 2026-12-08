// Helpers for showing and speaking answers. Answers cite manual pages as "[p. 12]" or
// "[p. 12, 14]" and wiring-drawing pages as "[d. 3]".

const CITATION = /\[(p|page|d|drawing)\.?\s*(\d+(?:\s*[,\-–]\s*\d+)*)\]/gi;

export interface Citation {
  /** "page" = a page of the manual, "drawing" = a page of the attached wiring drawing. */
  kind: "page" | "drawing";
  pages: number[];
  /** Position of the "[...]" in the text. */
  start: number;
  end: number;
}

/** Every citation in an answer, in order. "[p. 12-14]" gives pages 12, 13 and 14. */
export function parseCitations(text: string): Citation[] {
  const out: Citation[] = [];
  for (const m of text.matchAll(CITATION)) {
    const pages: number[] = [];
    for (const part of m[2].split(",")) {
      const [a, b] = part.split(/[-–]/).map((s) => Number(s.trim()));
      if (b && b >= a && b - a <= 50) for (let p = a; p <= b; p++) pages.push(p);
      else if (a) pages.push(a);
    }
    out.push({ kind: m[1].toLowerCase().startsWith("d") ? "drawing" : "page", pages, start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

/** Answer text ready for text-to-speech: no citations, no markdown symbols. */
export function speakableText(markdown: string): string {
  return markdown
    .replace(CITATION, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`#>|]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/\n{2,}/g, ".\n")
    .trim();
}

/**
 * For speaking an answer while it is still streaming: how many characters at the start of `text`
 * form complete sentences (0 if none yet). Never cuts inside a "[p. 12]" or after a list number "1.".
 */
export function completeSentenceEnd(text: string): number {
  let end = 0;
  for (const m of text.matchAll(/[.!?।](?=\s)|\n/g)) {
    const i = m.index!;
    const line = text.slice(text.lastIndexOf("\n", i - 1) + 1, i);
    if (m[0] === "." && /^\s*\d+$/.test(line)) continue;
    const head = text.slice(0, i + 1);
    if (head.lastIndexOf("[") > head.lastIndexOf("]")) continue;
    end = i + 1;
  }
  return end;
}
