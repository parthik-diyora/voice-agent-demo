import type { Lang } from "../store.js";

/**
 * A pluggable voice provider. To add a new STT/TTS model (e.g. a free self-hosted
 * model or Sarvam AI), create a file in this folder that implements this interface
 * and register it in ./index.ts. The frontend automatically switches from the
 * browser's speech APIs to the server endpoints when a provider implements them.
 */
export interface VoiceProvider {
  name: string;
  /** Speech-to-text. `lang` is a hint (may be undefined for auto-detect). */
  transcribe?(audio: Buffer, mimeType: string, lang?: Lang): Promise<{ text: string; lang?: Lang }>;
  /** Text-to-speech. Returns encoded audio (e.g. audio/mpeg or audio/wav). */
  synthesize?(text: string, lang: Lang, voice?: string): Promise<{ audio: Buffer; mimeType: string }>;
  /** Voices the user may choose from per language (shown in Settings), and the default for each. */
  voices?: Record<Lang, { id: string; label: string }[]>;
  defaultVoices?: Record<Lang, string>;
}
