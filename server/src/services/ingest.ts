import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { documents, type DocumentRecord } from "../store.js";
import { extractPages } from "./pdf.js";
import { getEmbeddings, getStore, deleteNamespace } from "./vector.js";
import { saveChunks, type StoredChunk } from "./chunks.js";

// Progress budget per stage (sums to 100).
const STAGE = { extract: [0, 20], chunk: [20, 25], embed: [25, 75], index: [75, 100] } as const;
const at = (s: readonly [number, number], f: number) => Math.round(s[0] + (s[1] - s[0]) * f);

export async function ingestDocument(doc: DocumentRecord, filePath: string) {
  const set = (p: Partial<DocumentRecord>) => documents.patch(doc.id, p);
  try {
    // 1. Extract
    set({ status: "extracting", progress: 0 });
    const pages = await extractPages(filePath, (d, t) => set({ pages: t, progress: at(STAGE.extract, d / t) }));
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
      const parts = await splitter.splitText(p.text);
      parts.forEach((t) => chunks.push({ id: `${doc.id}-${chunks.length}`, docId: doc.id, page: p.page, text: t }));
    }
    saveChunks(doc.id, chunks);
    set({ chunks: chunks.length, progress: STAGE.chunk[1] });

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
