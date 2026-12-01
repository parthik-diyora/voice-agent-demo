import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { config, missingKeys } from "../config.js";
import { defaultCompany, documents, type DocumentRecord } from "../store.js";
import { ingestDocument } from "../services/ingest.js";
import { deleteNamespace } from "../services/vector.js";
import { deleteChunks } from "../services/chunks.js";
import { attachedManual, isGlobalDrawing } from "../services/sidecar.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.pdf`),
  }),
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");
    if (ok) cb(null, true);
    else cb(new Error("Only PDF files are supported"));
  },
});

export const documentsRouter = Router();

// `attachedTo`: this document is a drawing answered together with that manual ("*" = with
// every manual), so the assistant does not offer it as a manual of its own.
documentsRouter.get("/", (_req, res) => {
  const all = documents.all();
  res.json(all.map((d) => ({ ...d, attachedTo: isGlobalDrawing(d) ? "*" : attachedManual(d, all)?.id })));
});

documentsRouter.get("/:id", (req, res) => {
  const d = documents.get(req.params.id);
  d ? res.json(d) : res.status(404).json({ error: "Not found" });
});

documentsRouter.get("/:id/file", (req, res) => {
  const d = documents.get(req.params.id);
  if (!d) return res.status(404).json({ error: "Not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(d.name)}"`);
  res.sendFile(path.join(config.uploadDir, d.fileName));
});

documentsRouter.post("/", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "PDF file is required (field name: file)" });
  const missing = missingKeys();
  if (missing.length) {
    fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: `Server is missing ${missing.join(", ")} in server/.env` });
  }
  // multer gives latin1-decoded names; restore UTF-8 (e.g. Gujarati file names).
  const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const doc: DocumentRecord = {
    id: randomUUID().slice(0, 8),
    name,
    company: String(req.body?.company || "").trim().slice(0, 60) || defaultCompany(name),
    companyManual: Boolean(String(req.body?.company || "").trim()),
    fileName: req.file.filename,
    size: req.file.size,
    pages: 0,
    chunks: 0,
    status: "uploaded",
    progress: 0,
    uploadedAt: new Date().toISOString(),
  };
  documents.upsert(doc);
  res.status(201).json(doc);
  // Process in the background; the client polls for status.
  void ingestDocument(doc, req.file.path);
});

/** Re-run ingestion on an uploaded PDF, e.g. after adding or fixing its diagram sidecar in server/knowledge/. */
documentsRouter.post("/:id/reindex", (req, res) => {
  const d = documents.get(req.params.id);
  if (!d) return res.status(404).json({ error: "Not found" });
  if (["extracting", "chunking", "embedding", "indexing"].includes(d.status))
    return res.status(409).json({ error: "Document is already being indexed" });
  res.status(202).json(documents.patch(d.id, { status: "uploaded", progress: 0 }));
  void ingestDocument(d, path.join(config.uploadDir, d.fileName));
});

/** Rename the company / product label of a manual. */
documentsRouter.patch("/:id", (req, res) => {
  const company = String(req.body?.company || "").trim().slice(0, 60);
  if (!company) return res.status(400).json({ error: "company is required" });
  const d = documents.patch(req.params.id, { company, companyManual: true });
  d ? res.json(d) : res.status(404).json({ error: "Not found" });
});

documentsRouter.delete("/:id", async (req, res) => {
  const d = documents.get(req.params.id);
  if (!d) return res.status(404).json({ error: "Not found" });
  try {
    await deleteNamespace(d.id);
  } catch (e) {
    console.warn("[delete] could not delete Pinecone namespace:", (e as Error).message);
  }
  deleteChunks(d.id);
  fs.rmSync(path.join(config.uploadDir, d.fileName), { force: true });
  documents.remove(d.id);
  res.json({ ok: true });
});
