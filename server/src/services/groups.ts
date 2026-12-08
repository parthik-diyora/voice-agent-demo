// Categories: documents of one product family (a controller's manual, its expansion boards,
// display, amendments, and the panel drawings built around it) are answered together.
// The assistant offers one choice per category; picking it searches every manual and every
// drawing in that category.
import { documents, type DocumentRecord } from "../store.js";
import { attachedManual, isGlobalDrawing } from "./sidecar.js";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The category name as stored, or the company label for documents without one. */
export const ownCategory = (d: DocumentRecord) => d.category?.trim() || d.company || d.name;

export interface Group {
  key: string;
  /** Display name of the category. */
  name: string;
  /** The document offered in the picker (and stored as a conversation's docId). */
  primary: DocumentRecord;
  manuals: DocumentRecord[];
  /** Drawings answered together with the manuals. */
  drawings: DocumentRecord[];
}

export function isDrawingDoc(d: DocumentRecord, all: DocumentRecord[] = documents.all()): boolean {
  return d.kind === "drawing" || isGlobalDrawing(d) || !!attachedManual(d, all);
}

/** Category key of a document; null for drawings answered in every chat (`manual: *`). */
function keyOf(d: DocumentRecord, all: DocumentRecord[], depth = 0): string | null {
  if (isGlobalDrawing(d)) return null;
  // A sidecar `manual: ...` line ties the drawing to that manual's category.
  const parent = depth < 3 ? attachedManual(d, all) : undefined;
  if (parent) return keyOf(parent, all, depth + 1);
  return squash(ownCategory(d)) || d.id;
}

/** All categories of ready documents. Drawings answered in every chat belong to none. */
export function groups(all: DocumentRecord[] = documents.all()): Group[] {
  const ready = all.filter((d) => d.status === "ready");
  const byKey = new Map<string, DocumentRecord[]>();
  for (const d of ready) {
    const k = keyOf(d, ready);
    if (k) byKey.set(k, [...(byKey.get(k) ?? []), d]);
  }
  return [...byKey.entries()].map(([key, docs]) => {
    let manuals = docs.filter((d) => !isDrawingDoc(d, ready));
    let drawings = docs.filter((d) => isDrawingDoc(d, ready));
    // A category of drawings only: they are the documents the user picks.
    if (!manuals.length) [manuals, drawings] = [drawings, []];
    // The biggest manual is the category's main document (e.g. the controller's user manual).
    const primary = [...manuals].sort((a, b) => b.pages - a.pages || a.uploadedAt.localeCompare(b.uploadedAt))[0];
    // Name from a document that has a category of its own; a sidecar drawing takes its manual's.
    const named = [primary, ...manuals, ...drawings].find((d) => d.category?.trim());
    return { key, name: named ? ownCategory(named) : primary.company || primary.name, primary, manuals, drawings };
  });
}

/** The category a document belongs to (the chosen manual of a conversation). */
export function groupOf(docId: string, all: DocumentRecord[] = documents.all()): Group | undefined {
  return groups(all).find((g) => g.manuals.some((d) => d.id === docId) || g.drawings.some((d) => d.id === docId));
}
