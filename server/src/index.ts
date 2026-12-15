import "./net.js"; // first: every later fetch keeps its connections open
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { config, missingKeys } from "./config.js";
import { documentsRouter } from "./routes/documents.js";
import { chatRouter, conversationsRouter, stats } from "./routes/chat.js";
import { voiceRouter } from "./routes/voice.js";
import { v1Router } from "./routes/v1.js";
import { phoneRouter } from "./routes/phone.js";
import { attachLive } from "./live/index.js";
import { usingRandomSecret } from "./auth/tokens.js";
import { getIndex, warmUp } from "./services/vector.js";
import { importLooseUploads } from "./services/ingest.js";
import { detectMissingCompanies } from "./services/company.js";
import { detectMissingCategories } from "./services/category.js";
import { sttProvider, ttsProvider } from "./voice/index.js";
import { flushStores } from "./store.js";

const app = express();
app.disable("x-powered-by");
// req.ip comes from X-Forwarded-For only when nginx on this machine forwarded the request.
app.set("trust proxy", "loopback");

// In production the frontend is served from this same origin, so other sites get no API access
// unless they are listed in CORS_ORIGIN. In development everything is allowed.
if (config.corsOrigins.length) app.use(cors({ origin: config.corsOrigins }));
else if (!config.isProd) app.use(cors());

// Mobile SDK API: its own token login, so it sits before the web app's BASIC_AUTH check.
// Native apps send no Origin header, so CORS does not apply to them.
app.use("/api/v1", v1Router);
// Phone agent (Sarvam) asks questions here with its own key (PHONE_API_KEY), so also before BASIC_AUTH.
app.use("/api/phone", express.json({ limit: "100kb" }), phoneRouter);

// The Android app for the team to install: put docvoice.apk in server/downloads (DOWNLOAD_DIR).
// Public like the app itself; signing in to the app still needs the team password.
const downloadDir = path.resolve(process.env.DOWNLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "../downloads"));
app.use("/download", express.static(downloadDir, { index: false, maxAge: 0 }));

// Optional login for the whole site (BASIC_AUTH=user:password). Without it anyone who finds the
// URL can upload and delete manuals and spend the API keys.
if (config.basicAuth) {
  const expected = Buffer.from(`Basic ${Buffer.from(config.basicAuth).toString("base64")}`);
  app.use((req, res, next) => {
    const got = Buffer.from(req.headers.authorization || "");
    if (got.length === expected.length && timingSafeEqual(got, expected)) return next();
    res.setHeader("WWW-Authenticate", 'Basic realm="DocVoice AI", charset="UTF-8"');
    res.status(401).send("Authentication required");
  });
}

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
  // Vite puts a content hash in every file name under /assets, so browsers may keep them forever.
  app.use("/assets", express.static(path.join(clientDist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(clientDist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  res.status(400).json({ error: err?.message || "Request failed" });
};
app.use(onError);

const onListening = () => {
  console.log(`Voice Agent API on http://${config.host || "localhost"}:${config.port}`);
  if (config.isProd && !config.basicAuth)
    console.warn("⚠  BASIC_AUTH is not set: anyone with the URL can use the app and its API keys.");
  if (config.sdk.accessCode && usingRandomSecret)
    console.warn("⚠  JWT_SECRET is not set: app sign-ins refresh their token after every restart.");
  const missing = missingKeys();
  if (missing.length) console.warn(`⚠  Missing in server/.env: ${missing.join(", ")}`);
  else
    getIndex()
      .then(() => console.log(`[pinecone] index "${config.pineconeIndex}" ready`))
      .then(warmUp)
      .then(detectMissingCompanies)
      .then(detectMissingCategories)
      .then(importLooseUploads)
      .catch((e) => console.error("[pinecone]", e.message));
};
const server = config.host ? app.listen(config.port, config.host, onListening) : app.listen(config.port, onListening);
// Live voice calls from the app: a WebSocket on the same port (/api/v1/live).
attachLive(server);

// A restart (pm2 reload, deploy, reboot) must not lose the last chat message or document change.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    flushStores();
    server.close(() => process.exit(0));
    // Open streams (a chat answer in progress) would keep the server alive; don't wait for them.
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
