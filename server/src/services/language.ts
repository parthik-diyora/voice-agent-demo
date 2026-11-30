import type { Lang } from "../store.js";

const GU = /[઀-૿]/g; // Gujarati block
const DEVA = /[ऀ-ॿ]/g; // Devanagari block

/**
 * Script-based detection: reliable for Gujarati / Devanagari script, and works for
 * mixed sentences like "EC160A માં motor autotuning કેવી રીતે કરવું?" (any native
 * script wins over embedded English terms). Returns null for pure Latin text so the
 * caller can let the LLM decide between English and romanized Hindi/Gujarati.
 */
export function detectScriptLang(text: string): Lang | null {
  const gu = (text.match(GU) || []).length;
  const hi = (text.match(DEVA) || []).length;
  if (gu === 0 && hi === 0) return null;
  return gu >= hi ? "gu" : "hi";
}

export const LANG_NAME: Record<Lang, string> = {
  en: "English",
  hi: "Hindi (Devanagari script)",
  gu: "Gujarati (Gujarati script)",
};

export const NOT_FOUND: Record<Lang, string> = {
  en: "I couldn't find this information in the uploaded manual.",
  hi: "मुझे अपलोड किए गए मैनुअल में यह जानकारी नहीं मिली।",
  gu: "મને અપલોડ કરેલા મેન્યુઅલમાં આ માહિતી મળી નથી.",
};

export const NO_DOCS: Record<Lang, string> = {
  en: "No manual is indexed yet. Please upload a PDF in the Knowledge Base first.",
  hi: "अभी कोई मैनुअल इंडेक्स नहीं हुआ है। कृपया पहले Knowledge Base में PDF अपलोड करें।",
  gu: "હજી કોઈ મેન્યુઅલ ઇન્ડેક્સ થયું નથી. કૃપા કરીને પહેલા Knowledge Base માં PDF અપલોડ કરો.",
};
