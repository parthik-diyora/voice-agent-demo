import { memo } from "react";
import ReactMarkdown from "react-markdown";
import { AudioLines, FileText, Pause, Play, Square, User, Volume2, Loader2, CircleAlert, Languages } from "lucide-react";
import { Button, Tip } from "@/components/ui";
import { langNative } from "@/lib/i18n";
import type { ChatMessage, ChatSource } from "@/lib/types";
import type { PlayState } from "@/lib/voice";
import { cn } from "@/lib/utils";

export function AssistantAvatar({ className }: { className?: string }) {
  return (
    <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm ring-2 ring-white", className)}>
      <AudioLines className="size-4" />
    </div>
  );
}

/**
 * Turn "[p. 12]" / "[p. 12, 14]" into markdown links rendered as clickable page chips.
 * "[d. 3]" is a page of the wiring drawing attached to the manual.
 */
function linkCitations(md: string): string {
  return md.replace(/\[(p(?:age)?|d(?:rawing)?)\.?\s*(\d+(?:\s*[,\-–]\s*\d+)*)\]/gi, (_m, kind: string, nums: string) => {
    const d = kind.toLowerCase().startsWith("d");
    return nums
      .split(/\s*[,\-–]\s*/)
      .map((n) => (d ? `[Drawing p.${n}](#dpage-${n})` : `[p.${n}](#page-${n})`))
      .join(" ");
  });
}

type SourceRef = Pick<ChatSource, "docId" | "docName" | "page">;

interface Props {
  message: ChatMessage;
  playState: PlayState;
  isActive: boolean;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onOpenSource: (s: SourceRef) => void;
  fallbackDoc?: { id: string; name: string };
}

export const MessageView = memo(function MessageView({ message: m, playState, isActive, onPlay, onPause, onResume, onStop, onOpenSource, fallbackDoc }: Props) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end gap-3">
        <div className="flex max-w-[85%] flex-col items-end sm:max-w-[75%]">
          <div lang={m.lang} className="rounded-2xl rounded-tr-md bg-brand-600 px-4 py-2.5 text-[15px] text-white shadow-sm">
            {m.content}
          </div>
          <span className="mt-1 flex items-center gap-1 pr-1 text-[11px] text-slate-400">
            <Languages className="size-3" /> {langNative(m.lang)}
          </span>
        </div>
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-2 ring-white">
          <User className="size-4" />
        </div>
      </div>
    );
  }

  if (m.pending) {
    return (
      <div className="flex gap-3">
        <AssistantAvatar />
        <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-xs">
          <span className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 animate-bounce rounded-full bg-brand-500" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </span>
          {m.content}
        </div>
      </div>
    );
  }

  const playing = isActive && playState === "playing";
  const paused = isActive && playState === "paused";
  const loading = isActive && playState === "loading";

  const refFor = (page: number, drawing: boolean): SourceRef | null => {
    const mine = m.sources?.filter((x) => !!x.drawing === drawing);
    const s = mine?.find((x) => x.page === page) ?? mine?.[0];
    if (s) return { docId: s.docId, docName: s.docName, page };
    // The fallback is the manual itself, which is the wrong PDF for a drawing page.
    return fallbackDoc && !drawing ? { docId: fallbackDoc.id, docName: fallbackDoc.name, page } : null;
  };

  return (
    <div className="flex gap-3">
      <AssistantAvatar />
      <div className="min-w-0 max-w-[92%] sm:max-w-[80%]">
        <div
          lang={m.lang}
          className={cn(
            "prose-chat rounded-2xl rounded-tl-md border bg-white px-4 py-3 text-[15px] leading-relaxed text-slate-700 shadow-xs transition-shadow",
            m.error ? "border-red-200 bg-red-50/60 text-red-700" : "border-slate-200",
            playing && "ring-2 ring-brand-200",
          )}
        >
          {m.error && <CircleAlert className="mb-1 size-4" />}
          <ReactMarkdown
            components={{
              a: ({ href, children }) => {
                const drawing = !!href?.startsWith("#dpage-");
                const page = drawing ? Number(href!.slice(7)) : href?.startsWith("#page-") ? Number(href.slice(6)) : null;
                if (!page)
                  return (
                    <a href={href} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                      {children}
                    </a>
                  );
                const ref = refFor(page, drawing);
                return (
                  <button
                    onClick={() => ref && onOpenSource(ref)}
                    className="mx-0.5 inline-flex -translate-y-px cursor-pointer items-center rounded-md bg-brand-50 px-1.5 py-px align-middle text-[11px] font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100"
                    title={drawing ? `Open wiring drawing page ${page}` : `Open page ${page}`}
                  >
                    {drawing ? "Drawing " : ""}p.{page}
                  </button>
                );
              },
            }}
          >
            {linkCitations(m.content)}
          </ReactMarkdown>
        </div>

        {!m.error && (
          <div className="mt-1.5 flex flex-wrap items-center gap-0.5 pl-1">
            {playing ? (
              <>
                <Tip label="Pause">
                  <Button variant="ghost" size="icon-sm" onClick={onPause}>
                    <Pause />
                  </Button>
                </Tip>
                <Tip label="Stop">
                  <Button variant="ghost" size="icon-sm" onClick={onStop}>
                    <Square />
                  </Button>
                </Tip>
                <span className="ml-1 flex h-3.5 items-center gap-[2px]">
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className="animate-bar h-full w-[2px] rounded bg-brand-500" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
              </>
            ) : paused ? (
              <>
                <Tip label="Resume">
                  <Button variant="ghost" size="icon-sm" onClick={onResume}>
                    <Play />
                  </Button>
                </Tip>
                <Tip label="Stop">
                  <Button variant="ghost" size="icon-sm" onClick={onStop}>
                    <Square />
                  </Button>
                </Tip>
              </>
            ) : loading ? (
              <Button variant="ghost" size="icon-sm" disabled>
                <Loader2 className="animate-spin" />
              </Button>
            ) : (
              <Tip label="Listen">
                <Button variant="ghost" size="icon-sm" onClick={onPlay}>
                  <Volume2 />
                </Button>
              </Tip>
            )}
            <span className="ml-1 flex items-center gap-1 text-[11px] text-slate-400">
              <Languages className="size-3" /> {langNative(m.lang)}
            </span>
          </div>
        )}

        {m.sources && m.sources.length > 0 && (
          <div className="mt-2">
            <p className="mb-1.5 pl-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">Sources</p>
            <div className="flex flex-wrap gap-1.5">
              {m.sources.map((s) => (
                <button
                  key={`${s.docId}-${s.page}`}
                  aria-label={s.drawing ? `Wiring drawing page ${s.page}` : `Page ${s.page}`}
                  onClick={() => onOpenSource(s)}
                  title={s.snippet}
                  className="flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/50"
                >
                  <FileText className="size-3.5 shrink-0 text-red-500" />
                  <span className="font-semibold text-slate-800">{s.drawing ? "Drawing page" : "Page"} {s.page}</span>
                  <span className="hidden max-w-52 truncate text-slate-500 sm:inline">{s.snippet.replace(/\s+/g, " ")}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
