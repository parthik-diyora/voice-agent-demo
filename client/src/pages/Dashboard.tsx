import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Boxes, FileText, Layers, MessageSquareText, Mic, Activity, CheckCircle2, CircleAlert } from "lucide-react";
import { PageHeader } from "@/components/Layout";
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Progress } from "@/components/ui";
import { StatusBadge, StatusSteps } from "@/components/DocStatus";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import type { Health, Stats } from "@/lib/types";
import { formatBytes, timeAgo } from "@/lib/utils";

function Stat({ icon: Icon, label, value, hint }: { icon: React.ElementType; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <Icon className="size-4 text-slate-400" />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

export default function Dashboard() {
  const { documents } = useApp();
  const [stats, setStats] = useState<Stats | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    api.stats().then(setStats).catch(() => {});
  }, [documents]);
  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  const processing = documents.filter((d) => !["ready", "failed"].includes(d.status));
  const ready = documents.filter((d) => d.status === "ready");

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
      <PageHeader
        title="Dashboard"
        description="Overview of your document knowledge base and voice assistant."
        actions={
          <Link to="/assistant">
            <Button>
              <MessageSquareText /> Open assistant
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={FileText} label="Total documents" value={stats?.totalDocuments ?? "–"} hint={`${stats?.readyDocuments ?? 0} ready`} />
        <Stat icon={Layers} label="Indexed pages" value={stats?.indexedPages ?? "–"} hint="Page-level citations" />
        <Stat icon={Boxes} label="Knowledge chunks" value={stats?.knowledgeChunks ?? "–"} hint="Vectors in Pinecone" />
        <Stat
          icon={Activity}
          label="Processing status"
          value={processing.length ? `${processing[0].progress}%` : ready.length ? "Ready" : "Idle"}
          hint={processing.length ? `${processing[0].status}…` : `${stats?.questionsAsked ?? 0} questions asked`}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Documents</CardTitle>
            <Link to="/knowledge" className="flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
              Manage <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          {documents.length ? (
            <ul className="divide-y divide-slate-100">
              {documents.slice(0, 5).map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 ring-1 ring-red-100">
                    <FileText className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{d.name}</p>
                    {d.status === "ready" || d.status === "failed" ? (
                      <p className="text-xs text-slate-500">
                        {d.pages} pages · {d.chunks} chunks · {formatBytes(d.size)} · {timeAgo(d.uploadedAt)}
                      </p>
                    ) : (
                      <div className="mt-1.5 space-y-1.5">
                        <StatusSteps status={d.status} />
                        <Progress value={d.progress} />
                      </div>
                    )}
                  </div>
                  <StatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<BookOpen className="size-5" />}
              title="No documents yet"
              body="Upload the EC160A manual to build the knowledge base."
              action={
                <Link to="/knowledge">
                  <Button size="sm">Upload PDF</Button>
                </Link>
              }
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>System</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <Row label="OpenAI" ok={health ? !health.missingKeys.includes("OPENAI_API_KEY") : undefined} detail={health?.chatModel} />
              <Row label="Pinecone" ok={health ? health.pinecone === "ok" : undefined} detail={health?.pinecone === "ok" ? health.pineconeIndex : health?.pinecone === "not_configured" ? "API key missing" : health?.pineconeError ? "Error" : undefined} />
              <Row label="Embeddings" ok={health ? !health.missingKeys.includes("OPENAI_API_KEY") : undefined} detail={health?.embeddingModel} />
              <Row label="Voice" ok={!!health} detail={health ? `STT: ${health.voiceStt} · TTS: ${health.voiceTts}` : undefined} />
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-brand-50 to-white">
            <CardContent>
              <div className="flex size-9 items-center justify-center rounded-lg bg-brand-600 text-white">
                <Mic className="size-4" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">Talk to your manual</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Ask by voice or text in English, हिन्दी or ગુજરાતી. Every answer cites its source page.
              </p>
              <Link to="/assistant">
                <Button size="sm" className="mt-3">
                  Start conversation <ArrowRight />
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, ok, detail }: { label: string; ok?: boolean; detail?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-600">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="truncate text-slate-500">{detail ?? "…"}</span>
        {ok === undefined ? null : ok ? (
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
        ) : (
          <CircleAlert className="size-3.5 shrink-0 text-amber-500" />
        )}
      </span>
    </div>
  );
}
