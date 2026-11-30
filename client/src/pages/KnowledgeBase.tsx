import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CloudUpload, Eye, FileText, Loader2, MessageSquareText, Trash2, CircleAlert } from "lucide-react";
import { PageHeader } from "@/components/Layout";
import { Button, Card, CardHeader, CardTitle, EmptyState, Progress, Sheet } from "@/components/ui";
import { StatusBadge, StatusSteps } from "@/components/DocStatus";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import type { DocumentRecord } from "@/lib/types";
import { cn, formatBytes, timeAgo } from "@/lib/utils";

export default function KnowledgeBase() {
  const { documents, refreshDocuments } = useApp();
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DocumentRecord | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please choose a PDF file.");
      return;
    }
    setError(null);
    setUploading({ name: file.name, pct: 0 });
    try {
      await api.upload(file, (pct) => setUploading({ name: file.name, pct }));
      await refreshDocuments();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(d: DocumentRecord) {
    if (!confirm(`Delete "${d.name}" and its index?`)) return;
    await api.deleteDocument(d.id).catch((e) => setError(e.message));
    await refreshDocuments();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
      <PageHeader title="Knowledge Base" description="Upload technical PDFs. They are extracted page by page, chunked, embedded and indexed for the assistant." />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void upload(e.dataTransfer.files[0]);
        }}
        onClick={() => !uploading && input.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
          drag ? "border-brand-500 bg-brand-50/60" : "border-slate-300 bg-slate-50/40 hover:border-slate-400 hover:bg-slate-50",
        )}
      >
        <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        {uploading ? (
          <div className="w-full max-w-sm">
            <Loader2 className="mx-auto size-6 animate-spin text-brand-600" />
            <p className="mt-3 truncate text-sm font-medium text-slate-900">Uploading {uploading.name}</p>
            <Progress value={uploading.pct} className="mt-3" />
            <p className="mt-1.5 text-xs text-slate-500">{uploading.pct}%</p>
          </div>
        ) : (
          <>
            <div className="flex size-11 items-center justify-center rounded-xl bg-white text-brand-600 shadow-xs ring-1 ring-slate-200">
              <CloudUpload className="size-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              Drop a PDF here or <span className="text-brand-700">browse</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">Text-based PDFs up to 150 MB · e.g. EC160A Operation Manual</p>
          </>
        )}
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <span className="text-xs text-slate-500">{documents.length} total</span>
        </CardHeader>

        {documents.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No documents" body="Uploaded PDFs will appear here with their indexing progress." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Document</th>
                  <th className="px-3 py-2.5 font-medium">Pages</th>
                  <th className="px-3 py-2.5 font-medium">Size</th>
                  <th className="px-3 py-2.5 font-medium">Chunks</th>
                  <th className="min-w-56 px-3 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.map((d) => {
                  const busy = !["ready", "failed"].includes(d.status);
                  return (
                    <tr key={d.id} className="align-top">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 ring-1 ring-red-100">
                            <FileText className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-xs truncate font-medium text-slate-900" title={d.name}>
                              {d.name}
                            </p>
                            <p className="text-xs text-slate-500">Uploaded {timeAgo(d.uploadedAt)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">{d.pages || "–"}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">{formatBytes(d.size)}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">{d.chunks || "–"}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={d.status} />
                          {busy && <span className="text-xs tabular-nums text-slate-500">{d.progress}%</span>}
                        </div>
                        {busy && (
                          <div className="mt-2 space-y-1.5">
                            <Progress value={d.progress} />
                            <StatusSteps status={d.status} />
                          </div>
                        )}
                        {d.status === "failed" && d.error && <p className="mt-1.5 max-w-xs text-xs text-red-600">{d.error}</p>}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          {d.status === "ready" && (
                            <Link to="/assistant">
                              <Button variant="ghost" size="icon-sm" title="Ask questions">
                                <MessageSquareText />
                              </Button>
                            </Link>
                          )}
                          <Button variant="ghost" size="icon-sm" title="View PDF" onClick={() => setPreview(d)}>
                            <Eye />
                          </Button>
                          <Button variant="danger" size="icon-sm" title="Delete" onClick={() => remove(d)} disabled={busy}>
                            <Trash2 />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Sheet open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title={preview?.name} description={preview ? `${preview.pages} pages` : undefined}>
        {preview && <iframe title="PDF" src={api.documentFileUrl(preview.id)} className="min-h-0 w-full flex-1" />}
      </Sheet>
    </div>
  );
}
