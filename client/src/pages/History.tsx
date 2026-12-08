import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { History as HistoryIcon, MessageSquareText, Trash2, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/Layout";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { api } from "@/lib/api";
import { langNative } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { ConversationSummary } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

export default function History() {
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const { conversationId, setConversation, documents } = useApp();
  const companyOf = (docId?: string) => ((d) => d?.category || d?.company)(documents.find((d) => d.id === docId));
  const nav = useNavigate();

  const load = () => api.conversations().then(setItems).catch(() => setItems([]));
  useEffect(() => {
    void load();
  }, []);

  async function remove(id: string) {
    await api.deleteConversation(id);
    if (id === conversationId) setConversation(undefined, []);
    void load();
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8">
      <PageHeader title="Conversation History" description="Reopen a past conversation to continue asking follow-up questions." />
      <Card>
        {items === null ? (
          <div className="p-6 text-sm text-slate-500">Loading…</div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon className="size-5" />}
            title="No conversations yet"
            body="Your chats with the assistant will be saved here."
            action={
              <Button size="sm" onClick={() => nav("/assistant")}>
                <MessageSquareText /> Start a conversation
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((c) => (
              <li key={c.id} className="group flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                <button className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" onClick={() => nav(`/assistant?c=${c.id}`)}>
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                    <MessageSquareText className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="truncate">{c.title}</span>
                      {companyOf(c.docId) && <Badge tone="brand" className="shrink-0">{companyOf(c.docId)}</Badge>}
                    </p>
                    <p className="truncate text-xs text-slate-500">{c.lastMessage}</p>
                  </div>
                  <div className="hidden shrink-0 text-right sm:block">
                    <p className="text-xs text-slate-500">{timeAgo(c.updatedAt)}</p>
                    <p className="text-[11px] text-slate-400">
                      {c.messageCount / 2} Q · {c.languages.map(langNative).join(", ")}
                    </p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-slate-300" />
                </button>
                <Button variant="danger" size="icon-sm" onClick={() => remove(c.id)} title="Delete">
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
