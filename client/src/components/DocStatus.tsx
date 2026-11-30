import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { Badge } from "./ui";
import type { DocStatus } from "@/lib/types";

export const STATUS_STEPS: DocStatus[] = ["uploaded", "extracting", "chunking", "embedding", "indexing", "ready"];

const LABEL: Record<DocStatus, string> = {
  uploaded: "Uploaded",
  extracting: "Extracting",
  chunking: "Chunking",
  embedding: "Embedding",
  indexing: "Indexing",
  ready: "Ready",
  failed: "Failed",
};

export function StatusBadge({ status }: { status: DocStatus }) {
  if (status === "ready")
    return (
      <Badge tone="green">
        <CheckCircle2 className="size-3" /> Ready
      </Badge>
    );
  if (status === "failed")
    return (
      <Badge tone="red">
        <CircleAlert className="size-3" /> Failed
      </Badge>
    );
  return (
    <Badge tone="amber">
      <Loader2 className="size-3 animate-spin" /> {LABEL[status]}
    </Badge>
  );
}

/** Horizontal stepper: Uploaded → Extracting → Chunking → Embedding → Indexing → Ready */
export function StatusSteps({ status }: { status: DocStatus }) {
  const current = status === "failed" ? -1 : STATUS_STEPS.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
      {STATUS_STEPS.map((s, i) => {
        const done = current > i || status === "ready";
        const active = current === i && status !== "ready";
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span
              className={
                done
                  ? "font-medium text-emerald-600"
                  : active
                    ? "font-semibold text-brand-700"
                    : "text-slate-400"
              }
            >
              {LABEL[s]}
            </span>
            {i < STATUS_STEPS.length - 1 && <span className="text-slate-300">›</span>}
          </li>
        );
      })}
    </ol>
  );
}
