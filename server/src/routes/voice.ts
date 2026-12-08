import { Router } from "express";
import multer from "multer";
import { sttProvider, ttsProvider } from "../voice/index.js";
import { liveAvailable } from "../live/index.js";
import type { Lang } from "../store.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
export const voiceRouter = Router();

const asLang = (v: unknown): Lang | undefined => (v === "en" || v === "hi" || v === "gu" ? v : undefined);

voiceRouter.get("/config", (_req, res) => {
  const stt = sttProvider();
  const tts = ttsProvider();
  res.json({ stt: stt.name, tts: tts.name, serverStt: !!stt.transcribe, serverTts: !!tts.synthesize, voices: tts.voices, defaultVoices: tts.defaultVoices, live: liveAvailable() });
});

voiceRouter.post("/stt", upload.single("audio"), async (req, res) => {
  const p = sttProvider();
  if (!p.transcribe) return res.status(501).json({ error: `STT provider "${p.name}" runs in the browser` });
  if (!req.file) return res.status(400).json({ error: "audio file is required" });
  try {
    // A language chosen in the UI; absent = the provider auto-detects.
    res.json(await p.transcribe(req.file.buffer, req.file.mimetype, asLang(req.body?.lang)));
  } catch (e: any) {
    console.error("[stt]", e?.message);
    res.status(502).json({ error: e?.message || "Transcription failed" });
  }
});

voiceRouter.post("/tts", async (req, res) => {
  const p = ttsProvider();
  if (!p.synthesize) return res.status(501).json({ error: `TTS provider "${p.name}" runs in the browser` });
  const text = String(req.body?.text || "").slice(0, 3000);
  const lang = asLang(req.body?.lang) ?? "en";
  if (!text) return res.status(400).json({ error: "text is required" });
  try {
    const out = await p.synthesize(text, lang, typeof req.body?.voice === "string" ? req.body.voice : undefined);
    res.setHeader("Content-Type", out.mimeType);
    res.send(out.audio);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || "Speech synthesis failed" });
  }
});
