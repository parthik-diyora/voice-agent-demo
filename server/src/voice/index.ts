// Voice providers are chosen separately for STT and TTS via server/.env:
//   VOICE_STT=sarvam | openai | browser     VOICE_TTS=sarvam | browser
// To add your own model: create a file implementing VoiceProvider (see types.ts)
// and register it in the maps below.
import { config } from "../config.js";
import type { VoiceProvider } from "./types.js";
import { openaiSttProvider } from "./openai.js";
import { sarvamProvider } from "./sarvam.js";

/** Browser = Web Speech API in the user's browser; no server-side work. */
const browser: VoiceProvider = { name: "browser" };

const sttProviders: Record<string, VoiceProvider> = { browser, openai: openaiSttProvider, sarvam: sarvamProvider };
const ttsProviders: Record<string, VoiceProvider> = { browser, sarvam: sarvamProvider };

export function sttProvider(): VoiceProvider {
  return sttProviders[config.voiceStt] ?? browser;
}
export function ttsProvider(): VoiceProvider {
  return ttsProviders[config.voiceTts] ?? browser;
}
