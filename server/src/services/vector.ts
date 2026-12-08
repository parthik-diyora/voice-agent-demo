import { Pinecone, type Index } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { OpenAIEmbeddings } from "@langchain/openai";
import { config } from "../config.js";

let pc: Pinecone | null = null;
let indexPromise: Promise<Index> | null = null;
let embeddings: OpenAIEmbeddings | null = null;

export function getEmbeddings(): OpenAIEmbeddings {
  if (!embeddings) {
    embeddings = new OpenAIEmbeddings({
      apiKey: config.openaiKey,
      model: config.embeddingModel,
      dimensions: config.embeddingDim,
      batchSize: 64,
      configuration: { baseURL: config.openaiBaseURL },
    });
  }
  return embeddings;
}

function client(): Pinecone {
  if (!pc) pc = new Pinecone({ apiKey: config.pineconeKey });
  return pc;
}

/** Returns the Pinecone index, creating a serverless one if it doesn't exist yet. */
export function getIndex(): Promise<Index> {
  if (!indexPromise) {
    indexPromise = (async () => {
      const p = client();
      const { indexes = [] } = await p.listIndexes();
      const existing = indexes.find((i) => i.name === config.pineconeIndex);
      if (!existing) {
        console.log(`[pinecone] creating index "${config.pineconeIndex}" (dim ${config.embeddingDim})...`);
        await p.createIndex({
          name: config.pineconeIndex,
          dimension: config.embeddingDim,
          metric: "cosine",
          spec: { serverless: { cloud: config.pineconeCloud, region: config.pineconeRegion } },
          waitUntilReady: true,
          suppressConflicts: true,
        });
      } else if (existing.dimension !== config.embeddingDim) {
        throw new Error(
          `Pinecone index "${config.pineconeIndex}" has dimension ${existing.dimension}, but embeddings are ${config.embeddingDim}. ` +
            `Use a different PINECONE_INDEX or set OPENAI_EMBEDDING_MODEL to match.`,
        );
      }
      return p.index(config.pineconeIndex);
    })().catch((e) => {
      indexPromise = null; // allow retry after fixing config
      throw e;
    });
  }
  return indexPromise;
}

/** One namespace per document so a document can be deleted cleanly. */
export async function getStore(docId: string): Promise<PineconeStore> {
  return new PineconeStore(getEmbeddings(), {
    pineconeIndex: await getIndex(),
    namespace: docId,
    maxConcurrency: 4,
  });
}

export async function deleteNamespace(docId: string) {
  const index = await getIndex();
  try {
    await index.namespace(docId).deleteAll();
  } catch (e: any) {
    // A namespace that never received vectors returns 404; that's fine.
    if (!String(e?.message || e).includes("404")) throw e;
  }
}

export interface VectorHit {
  id: string;
  page: number;
  text: string;
  score: number;
}

/**
 * Fast multi-query search: the caller embeds all queries in ONE batch request, then we hit
 * Pinecone directly in parallel (skips LangChain's per-query embedding round trips).
 */
export async function searchVectors(docId: string, vectors: number[][], topK = 6): Promise<VectorHit[][]> {
  const ns = (await getIndex()).namespace(docId);
  const results = await Promise.all(vectors.map((vector) => ns.query({ vector, topK, includeMetadata: true })));
  return results.map((r) =>
    (r.matches ?? []).map((m) => ({
      id: m.id,
      page: Number(m.metadata?.page),
      text: String(m.metadata?.text ?? ""),
      score: m.score ?? 0,
    })),
  );
}

let warmVector: number[] | null = null;
let warming: Promise<void> | null = null;
/**
 * Open as many Pinecone connections as one question uses (its queries run in parallel: about 4
 * per manual or drawing), plus the embeddings / LLM connection, so the next question finds them
 * open. Called when a live call starts and every minute during it. Each query reads 1 match.
 */
export function warmConnections(parallel = 16): Promise<void> {
  warming ??= (async () => {
    try {
      const embed = getEmbeddings().embedDocuments(["warm up"]);
      warmVector ??= (await embed)[0];
      const index = await getIndex();
      await Promise.all([embed, ...Array.from({ length: parallel }, () => index.query({ vector: warmVector!, topK: 1 }))]);
    } catch (e: any) {
      console.warn("[warm] skipped:", e?.message || e);
    } finally {
      warming = null;
    }
  })();
  return warming;
}

/** Open the Pinecone + embeddings connections at startup so the first question isn't slow. */
export async function warmUp(): Promise<void> {
  const t = Date.now();
  try {
    const [index, [vec]] = await Promise.all([getIndex(), getEmbeddings().embedDocuments(["warm up"])]);
    await index.query({ vector: vec, topK: 1 });
    console.log(`[warmup] Pinecone + embeddings ready in ${Date.now() - t} ms`);
  } catch (e: any) {
    console.warn("[warmup] skipped:", e?.message || e);
  }
}
