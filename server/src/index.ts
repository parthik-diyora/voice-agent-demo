import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { config, missingKeys } from "./config.js";
import { documentsRouter } from "./routes/documents.js";
import { chatRouter, conversationsRouter, stats } from "./routes/chat.js";
import { voiceRouter } from "./routes/voice.js";
import { getIndex, warmUp } from "./services/vector.js";
import { importLooseUploads } from "./services/ingest.js";
import { detectMissingCompanies } from "./services/company.js";
import { sttProvider, ttsProvider } from "./voice/index.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  const missing = missingKeys();
  let pinecone: "ok" | "error" | "not_configured" = "not_configured";
  let pineconeError: string | undefined;
  if (!missing.includes("PINECONE_API_KEY")) {
    try {
      await getIndex();
      pinecone = "ok";
    } catch (e: any) {
      pinecone = "error";
      pineconeError = e?.message;
    }
  }
  res.json({
    ok: missing.length === 0 && pinecone === "ok",
    missingKeys: missing,
    pinecone,
    pineconeError,
    pineconeIndex: config.pineconeIndex,
    provider: config.provider,
    chatModel: config.chatModel,
    sttModel: config.sttModel,
    embeddingModel: config.embeddingModel,
    voiceStt: sttProvider().name,
    voiceTts: ttsProvider().name,
  });
});
app.get("/api/stats", (_req, res) => res.json(stats()));
app.use("/api/documents", documentsRouter);
app.use("/api/chat", chatRouter);
app.use("/api/conversations", conversationsRouter);
app.use("/api/voice", voiceRouter);

// Serve the built frontend if present (single-port mode: npm run build in /client).
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  res.status(400).json({ error: err?.message || "Request failed" });
};
app.use(onError);

app.listen(config.port, () => {
  console.log(`Voice Agent API on http://localhost:${config.port}`);
  const missing = missingKeys();
  if (missing.length) console.warn(`⚠  Missing in server/.env: ${missing.join(", ")}`);
  else
    getIndex()
      .then(() => console.log(`[pinecone] index "${config.pineconeIndex}" ready`))
      .then(warmUp)
      .then(detectMissingCompanies)
      .then(importLooseUploads)
      .catch((e) => console.error("[pinecone]", e.message));
});
