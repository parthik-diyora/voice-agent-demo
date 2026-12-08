// Turning a streamed markdown answer into speakable sentences (same rules as the apps use).

const CITATION = /\[(p|page|d|drawing)\.?\s*(\d+(?:\s*[,\-–]\s*\d+)*)\]/gi;

/** Answer text ready for text-to-speech: no citations, no markdown symbols. */
export function speakableText(markdown: string): string {
  return markdown
    .replace(CITATION, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`#>|]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/\n{2,}/g, ".\n")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * How many characters at the start of `text` form complete sentences (0 if none yet).
 * Never cuts inside a "[p. 12]" or after a list number "1.".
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

/**
 * Where the first clause of an answer ends (after ", " / "; " / ": " once at least `minChars`
 * have been written), so speech can start before the whole first sentence is written. 0 if none.
 * Never inside "[p. 12]" or a number like "1,000".
 */
export function firstClauseEnd(text: string, minChars = 30): number {
  for (const m of text.matchAll(/[,;:，](?=\s)/g)) {
    const i = m.index!;
    if (i < minChars) continue;
    const head = text.slice(0, i + 1);
    if (head.lastIndexOf("[") > head.lastIndexOf("]")) continue;
    if (/\d$/.test(text.slice(0, i)) && /^\s*\d/.test(text.slice(i + 1))) continue;
    return i + 1;
  }
  return 0;
}

// \p{M}: Indian scripts write vowels as combining marks (हाँ = ह + ा + ँ); they are part of the word.
const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Sounds people make while listening; they never stop the answer. */
const BACKCHANNEL = new Set([
  "hmm", "hm", "mm", "mhm", "uh", "um", "ah", "oh", "ok", "okay", "yes", "yeah", "yah", "right", "haan", "han", "ha", "ji", "achha", "acha",
  "हाँ", "हां", "जी", "हम्म", "अच्छा", "ठीक", "है", "हा", "હા", "હં", "ઓકે", "બરાબર", "ಹಾಂ", "ಹೌದು", "ஆம்", "అవును",
]);
/** Short words that do stop the answer on their own. */
const STOP_WORDS = new Set(["stop", "wait", "ruko", "ruk", "bas", "रुको", "रुकिए", "बस", "રોકો", "બસ", "ઊભા"]);

/**
 * Whether speech heard while the agent talks is the user taking over, or only the agent's own
 * voice coming back through the microphone (echo), a "hmm", or noise.
 * `spoken` is the text the agent is saying now. `minWords`: 3 for partial transcripts (their first
 * words are often misheard echo), 2 for final ones.
 */
export function isBargeIn(heard: string, spoken: string, minWords = 2): boolean {
  const w = words(heard);
  if (!w.length) return false;
  if (w.some((x) => STOP_WORDS.has(x))) return true;
  if (w.length < minWords || w.every((x) => BACKCHANNEL.has(x))) return false;
  return !isEcho(heard, spoken);
}

/** Letter triples of the text without spaces: "over current" and "overcurrent" look the same. */
function trigrams(t: string): string[] {
  const s = words(t).join("");
  const out: string[] = [];
  for (let i = 0; i + 3 <= s.length; i++) out.push(s.slice(i, i + 3));
  return out;
}

/**
 * Most of what was heard is in what the agent is saying: its own voice, picked up by the microphone.
 * Compared by letter triples, not words, because recognition spells the agent's words its own way
 * ("OC one", "overcurrent"); a real question shares only a few of them.
 */
export function isEcho(heard: string, spoken: string): boolean {
  if (!spoken) return false;
  const h = trigrams(heard);
  if (!h.length) {
    // One or two letters: a word the agent said, or not.
    const w = words(heard);
    return w.length > 0 && w.every((x) => words(spoken).includes(x));
  }
  const said = new Set(trigrams(spoken));
  return h.filter((x) => said.has(x)).length / h.length >= 0.6;
}

/** Thanks / greetings / "ok": no "let me check" before answering these. */
export function isSmallTalk(text: string): boolean {
  const t = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").trim();
  if (!t) return true;
  return /^(ok(ay)?|thanks?( you)?|thank you( so much| very much)?|hello|hi|hey|bye|good (morning|evening|night)|yes|no|got it|fine|great|धन्यवाद|शुक्रिया|ठीक है|हाँ|नहीं|नमस्ते|આભાર|બરાબર|હા|ના|નમસ્તે)( \S+)?$/u.test(t);
}
