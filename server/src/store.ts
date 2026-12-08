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
  /** Company / product this manual belongs to; the assistant asks the user to pick one. */
  company: string;
  /** Full manufacturer name as printed in the PDF. */
  manufacturer?: string;
  /** The user typed this name, so it is never replaced by the detected one. */
  companyManual?: boolean;
  /** The name was read from the PDF text. */
  companyDetected?: boolean;
  /**
   * Main category (product family, e.g. "VEGA"). Documents of one category are answered
   * together: the controller's manuals plus the panel drawings built around it.
   */
  category?: string;
  /** The user typed the category, so it is never replaced by the detected one. */
  categoryManual?: boolean;
  /** Category and kind were read from the PDF (or from its upload folder). */
  categoryDetected?: boolean;
  /** A manual / guide / datasheet, or a panel drawing (wiring diagram, schematic). */
  kind?: "manual" | "drawing";
  /** Path inside the uploads folder; a sub folder (e.g. "VEGA/x.pdf") names the category. */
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
  /** The page is from a wiring drawing attached to the manual (cited as [d. N]). */
  drawing?: boolean;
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
  /** The manual (document id = Pinecone namespace) this conversation is answered from. */
  docId?: string;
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
    this.timer = setTimeout(() => this.write(), 200);
  }
  private write() {
    this.timer = null;
    // Write to a temp file and rename, so a crash mid-write can't leave a corrupt file.
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2));
    fs.renameSync(tmp, this.file);
  }
  /** Write a pending change now (called before the process exits). */
  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.write();
  }
}

export const documents = new JsonCollection<DocumentRecord>(path.join(config.dataDir, "documents.json"));
export const conversations = new JsonCollection<Conversation>(path.join(config.dataDir, "conversations.json"));

/** Save anything still waiting in the debounce window; a restart (deploy, reboot) must not lose it. */
export function flushStores() {
  documents.flush();
  conversations.flush();
}

export const defaultCompany =(fileName: string) => fileName.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim() || "Manual";

// Documents saved before manuals had a company label.
for (const d of documents.all()) {
  if (!d.company) documents.patch(d.id, { company: defaultCompany(d.name) });
}

// Documents that were mid-processing when the server stopped can't resume; mark them failed.
for (const d of documents.all()) {
  if (!["ready", "failed"].includes(d.status)) {
    documents.patch(d.id, { status: "failed", error: "Processing interrupted (server restarted). Please re-upload." });
  }
}
