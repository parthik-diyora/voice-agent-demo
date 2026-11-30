import type { Lang } from "./types";

export const LANGS: { code: Lang; label: string; native: string; bcp47: string }[] = [
  { code: "en", label: "English", native: "English", bcp47: "en-IN" },
  { code: "hi", label: "Hindi", native: "हिन्दी", bcp47: "hi-IN" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી", bcp47: "gu-IN" },
];

export const bcp47 = (l: Lang) => LANGS.find((x) => x.code === l)!.bcp47;
export const langLabel = (l: Lang) => LANGS.find((x) => x.code === l)!.label;
export const langNative = (l: Lang) => LANGS.find((x) => x.code === l)!.native;

export const WELCOME: Record<Lang, { title: string; body: string }> = {
  en: {
    title: "Hello! I'm your document assistant.",
    body: "You can ask me anything about the uploaded manual in English, Hindi or Gujarati.",
  },
  hi: {
    title: "नमस्ते! मैं आपका डॉक्यूमेंट असिस्टेंट हूँ।",
    body: "आप अपलोड किए गए मैनुअल के बारे में अंग्रेज़ी, हिंदी या गुजराती में कुछ भी पूछ सकते हैं।",
  },
  gu: {
    title: "નમસ્તે! હું તમારો ડોક્યુમેન્ટ આસિસ્ટન્ટ છું.",
    body: "તમે અપલોડ કરેલા મેન્યુઅલ વિશે અંગ્રેજી, હિન્દી અથવા ગુજરાતીમાં કંઈ પણ પૂછી શકો છો.",
  },
};

/** First question of every chat when more than one manual is indexed. */
export const PICK: Record<Lang, { title: string; body: string }> = {
  en: { title: "Which company's manual do you need help with?", body: "Choose one and I'll answer only from that manual." },
  hi: { title: "आपको किस कंपनी के मैनुअल में मदद चाहिए?", body: "एक चुनें, मैं सिर्फ़ उसी मैनुअल से जवाब दूँगा।" },
  gu: { title: "તમારે કઈ કંપનીના મેન્યુઅલ માટે મદદ જોઈએ છે?", body: "એક પસંદ કરો, હું ફક્ત તે જ મેન્યુઅલમાંથી જવાબ આપીશ." },
};

export const UI: Record<Lang, { placeholder: string; listening: string; thinking: string }> = {
  en: { placeholder: "Ask about the manual…", listening: "Listening…", thinking: "Searching the manual…" },
  hi: { placeholder: "मैनुअल के बारे में पूछें…", listening: "सुन रहा हूँ…", thinking: "मैनुअल में खोज रहा हूँ…" },
  gu: { placeholder: "મેન્યુઅલ વિશે પૂછો…", listening: "સાંભળી રહ્યો છું…", thinking: "મેન્યુઅલમાં શોધી રહ્યો છું…" },
};

/** Client-side script detection, mirrors the server (used for mic language + UI hints). */
export function detectLang(text: string): Lang | null {
  const gu = (text.match(/[઀-૿]/g) || []).length;
  const hi = (text.match(/[ऀ-ॿ]/g) || []).length;
  if (!gu && !hi) return null;
  return gu >= hi ? "gu" : "hi";
}
