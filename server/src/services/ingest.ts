import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { defaultCompany, documents, type DocumentRecord } from "../store.js";
import { extractPages } from "./pdf.js";
import { getEmbeddings, getStore, deleteNamespace } from "./vector.js";
import { saveChunks, type StoredChunk } from "./chunks.js";
import { detectCompany } from "./company.js";
import { detectCategory, folderCategory } from "./category.js";
import { loadSidecar, sidecarCompany, splitSidecarPage } from "./sidecar.js";

// Progress budget per stage (sums to 100).
const STAGE = { extract: [0, 20], chunk: [20, 25], embed: [25, 75], index: [75, 100] } as const;
const at = (s: readonly [number, number], f: number) => Math.round(s[0] + (s[1] - s[0]) * f);

export async function ingestDocument(doc: DocumentRecord, filePath: string) {
  const set = (p: Partial<DocumentRecord>) => documents.patch(doc.id, p);
  try {
    // 1. Extract
    set({ status: "extracting", progress: 0 });
    const pages = await extractPages(filePath, (d, t) => set({ pages: t, progress: at(STAGE.extract, d / t) }));
    // Drawings: swap the jumbled pdf.js labels for the verified transcription (see sidecar.ts).
    const sidecar = loadSidecar(doc.name);
    if (sidecar) {
      for (const p of pages) if (sidecar.has(p.page)) p.text = sidecar.get(p.page)!;
      console.log(`[ingest] ${doc.name}: using verified diagram text for pages ${[...sidecar.keys()].join(", ")}`);
    }
    const textPages = pages.filter((p) => p.text.length > 20);
    if (!textPages.length) throw new Error("No extractable text found. The PDF may be scanned images (OCR not supported in this demo).");

    // 2. Chunk (per page, so every chunk keeps an exact page number)
    set({ status: "chunking", progress: STAGE.chunk[0] });
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1200,
      chunkOverlap: 200,
      separators: ["\n\n", "\n", ". ", " ", ""],
    });
    const chunks: StoredChunk[] = [];
    for (const p of textPages) {
      const parts = sidecar?.has(p.page)
        ? (await Promise.all(splitSidecarPage(p.text).map((s) => (s.length > 2000 ? splitter.splitText(s) : [s])))).flat()
        : await splitter.splitText(p.text);
      parts.forEach((t) => chunks.push({ id: `${doc.id}-${chunks.length}`, docId: doc.id, page: p.page, text: t }));
    }
    saveChunks(doc.id, chunks);
    set({ chunks: chunks.length, progress: STAGE.chunk[1] });

    // Name the manual after the company printed in it (before it shows up as ready).
    const label = sidecarCompany(doc.name);
    if (label && !doc.companyManual) set({ company: label, companyDetected: true });
    else await detectCompany(doc.id);
    // Main category + manual / drawing, so it is answered together with its product family.
    await detectCategory(doc.id);

    // 3. Embed (in batches, with progress)
    set({ status: "embedding" });
    const emb = getEmbeddings();
    const vectors: number[][] = [];
    const batch = 64;
    for (let i = 0; i < chunks.length; i += batch) {
      const slice = chunks.slice(i, i + batch);
      // The page tag is embedded too; it helps queries like "what's on page 40".
      vectors.push(...(await emb.embedDocuments(slice.map((c) => `${doc.name} (page ${c.page})\n${c.text}`))));
      set({ progress: at(STAGE.embed, Math.min(1, (i + batch) / chunks.length)) });
    }

    // 4. Index into Pinecone
    set({ status: "indexing" });
    await deleteNamespace(doc.id);
    const store = await getStore(doc.id);
    const upsertBatch = 100;
    for (let i = 0; i < chunks.length; i += upsertBatch) {
      const slice = chunks.slice(i, i + upsertBatch);
      await store.addVectors(
        vectors.slice(i, i + upsertBatch),
        slice.map(
          (c) => new Document({ pageContent: c.text, metadata: { docId: doc.id, docName: doc.name, page: c.page } }),
        ),
        { ids: slice.map((c) => c.id) },
      );
      set({ progress: at(STAGE.index, Math.min(1, (i + upsertBatch) / chunks.length)) });
    }

    set({ status: "ready", progress: 100, readyAt: new Date().toISOString(), error: undefined });
    console.log(`[ingest] ${doc.name}: ${pages.length} pages, ${chunks.length} chunks`);
  } catch (e: any) {
    console.error(`[ingest] ${doc.name} failed:`, e);
    set({ status: "failed", error: e?.message || String(e) });
  }
}

/**
 * PDFs copied straight into server/uploads (not uploaded through the UI) are registered
 * and indexed at startup, each into its own namespace. The company label defaults to the
 * file name and can be renamed in the Knowledge Base. PDFs in a sub folder
 * (uploads/VEGA/*.pdf) form one category named after the folder.
 */
export async function importLooseUploads() {
  const known = new Set(documents.all().map((d) => d.fileName.replace(/\\/g, "/")));
  const isPdf = (f: string) => f.toLowerCase().endsWith(".pdf");
  const top = fs.readdirSync(config.uploadDir, { withFileTypes: true });
  const loose = [
    ...top.filter((e) => e.isFile() && isPdf(e.name)).map((e) => e.name),
    ...top
      .filter((e) => e.isDirectory())
      .flatMap((dir) => fs.readdirSync(path.join(config.uploadDir, dir.name)).filter(isPdf).map((f) => `${dir.name}/${f}`)),
  ].filter((f) => !known.has(f));
  // Biggest first, so a category's main manual is indexed before its boards and drawings.
  const size = (f: string) => fs.statSync(path.join(config.uploadDir, f)).size;
  for (const fileName of loose.sort((a, b) => size(b) - size(a))) {
    const filePath = path.join(config.uploadDir, fileName);
    const name = path.posix.basename(fileName);
    const doc: DocumentRecord = {
      id: randomUUID().slice(0, 8),
      name,
      company: defaultCompany(name),
      category: folderCategory(fileName) || undefined,
      fileName,
      size: fs.statSync(filePath).size,
      pages: 0,
      chunks: 0,
      status: "uploaded",
      progress: 0,
      uploadedAt: new Date().toISOString(),
    };
    documents.upsert(doc);
    console.log(`[ingest] found ${fileName} in uploads; indexing as "${doc.company}" (namespace ${doc.id})`);
    await ingestDocument(doc, filePath);
  }
}
