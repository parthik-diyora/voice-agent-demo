// Tiny JSON-file persistence: enough for a local demo, no database needed.
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

export type DocStatus =
  | "uploaded" | "extracting" | "chunking" | "embedding" | "indexing" | "ready" | "failed";

export type Lang = "en" | "hi" | "gu";

export interface DocumentRecord {
  id: string;
  name: string;
  fileName: string;
  size: number;
  pages: number;
  chunks: number;
  status: DocStatus;
  progress: number; // 0..100
  error?: string;
  uploadedAt: string;
  readyAt?: string;
}

export interface ChatSource {
  docId: string;
  docName: string;
  page: number;
  snippet: string;
  score: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  lang: Lang;
  sources?: ChatSource[];
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.uploadDir, { recursive: true });

class JsonCollection<T extends { id: string }> {
  private items: T[] = [];
  private timer: NodeJS.Timeout | null = null;
  constructor(private file: string) {
    try {
      this.items = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      this.items = [];
    }
  }
  all(): T[] {
    return this.items;
  }
  get(id: string): T | undefined {
    return this.items.find((i) => i.id === id);
  }
  upsert(item: T): T {
    const idx = this.items.findIndex((i) => i.id === item.id);
    if (idx >= 0) this.items[idx] = item;
    else this.items.unshift(item);
    this.save();
    return item;
  }
  patch(id: string, p: Partial<T>): T | undefined {
    const item = this.get(id);
    if (!item) return;
    Object.assign(item, p);
    this.save();
    return item;
  }
  remove(id: string) {
    this.items = this.items.filter((i) => i.id !== id);
    this.save();
  }
  // Debounced write so frequent progress updates don't thrash the disk.
  private save() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      // Write to a temp file and rename, so a crash mid-write can't leave a corrupt file.
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2));
      fs.renameSync(tmp, this.file);
    }, 200);
  }
}

export const documents = new JsonCollection<DocumentRecord>(path.join(config.dataDir, "documents.json"));
export const conversations = new JsonCollection<Conversation>(path.join(config.dataDir, "conversations.json"));

// Documents that were mid-processing when the server stopped can't resume; mark them failed.
for (const d of documents.all()) {
  if (!["ready", "failed"].includes(d.status)) {
    documents.patch(d.id, { status: "failed", error: "Processing interrupted (server restarted). Please re-upload." });
  }
}
