import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUp, BookOpen, Languages, Building2, FileText, Headphones, Loader2, Mic, Plus, Square, Volume2, VolumeX, X, ExternalLink } from "lucide-react";
import { Button, Select, Sheet, Tip } from "@/components/ui";
import { AssistantAvatar, MessageView } from "@/components/chat/Message";
import { api } from "@/lib/api";
import { useApp, type Settings } from "@/lib/store";
import { detectLang, LANGS, PICK, UI, WELCOME } from "@/lib/i18n";
import { completeSentenceEnd, speakableText, useSpeechInput, useSpeechOutput, useVoiceConfig } from "@/lib/voice";
import type { ChatMessage, ChatSource, DocumentRecord, Lang } from "@/lib/types";
import { cn } from "@/lib/utils";

type SourceRef = Pick<ChatSource, "docId" | "docName" | "page">;

const uid = () => Math.random().toString(36).slice(2);

const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** What the picker shows: the category (all its manuals and drawings are answered together). */
const label = (d: DocumentRecord) => d.category || d.company;

const GENERIC = new Set(["lift", "electric", "series", "elevator", "manual", "controller", "inverter", "drive", "the", "for", "and"]);

/**
 * Lets the user answer "which manual?" by typing or saying the company ("Fuji", "INVT ma door
 * close thatu nathi") instead of tapping a button. A manual matches when the message contains a
 * word of its company name that no other manual shares. `rest` = words left for a real question.
 */
function matchManual(text: string, docs: DocumentRecord[]): { doc: DocumentRecord; rest: number } | null {
  const said = words(text);
  const hits = docs.filter((d) => {
    const own = words(label(d)).filter((w) => w.length >= 3 && !GENERIC.has(w) && !docs.some((o) => o.id !== d.id && words(label(o)).includes(w)));
    return own.some((w) => said.includes(w));
  });
  if (hits.length !== 1) return null;
  const name = new Set(words(label(hits[0])));
  return { doc: hits[0], rest: said.filter((w) => !name.has(w)).length };
}

/** "3 manuals · 1 drawing · 420 pages" for a category; "Fuji Electric · 254 pages" for a single manual. */
function groupSummary(d: DocumentRecord, all: DocumentRecord[]): string {
  const docs = [d, ...all.filter((o) => o.status === "ready" && o.attachedTo === d.id)];
  const pages = docs.reduce((s, o) => s + o.pages, 0);
  if (docs.length === 1) return `${d.manufacturer ? `${d.manufacturer} · ` : ""}${d.pages} pages`;
  const drawings = docs.filter((o) => o.drawing).length;
  const manuals = docs.length - drawings;
  const part = (n: number, w: string) => (n ? [`${n} ${w}${n > 1 ? "s" : ""}`] : []);
  return [...part(manuals, "manual"), ...part(drawings, "drawing"), `${pages} pages`].join(" · ");
}

export default function Assistant() {
  const { documents, settings, updateSettings, conversationId, messages, manualId, setManualId, setConversation, setConversationId, setMessages } = useApp();
  const voiceCfg = useVoiceConfig();
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<SourceRef | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const lastInputWasVoice = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // One choice per category: its other manuals and drawings are answered with it, so they are not a choice of their own.
  const readyDocs = documents.filter((d) => d.status === "ready" && !d.attachedTo);
  const processingDoc = documents.find((d) => !["ready", "failed"].includes(d.status));
  // Every chat is about ONE manual. With several indexed, the user is asked which company first.
  const manual = readyDocs.find((d) => d.id === manualId) ?? (readyDocs.length === 1 ? readyDocs[0] : undefined);
  const needPick = readyDocs.length > 1 && !manual;

  // Language picked in the header; "auto" = detected from the last message.
  const fixedLang = settings.language === "auto" ? undefined : settings.language;
  const convLang: Lang = useMemo(() => {
    if (fixedLang) return fixedLang;
    for (let i = messages.length - 1; i >= 0; i--) if (!messages[i].pending && !messages[i].error) return messages[i].lang;
    return "en";
  }, [messages, fixedLang]);

  /* ---------------- open conversation from history (?c=id) ---------------- */
  useEffect(() => {
    const id = params.get("c");
    if (!id || id === conversationId) return;
    api
      .conversation(id)
      .then((c) => setConversation(c.id, c.messages, c.docId))
      .catch(() => setNotice("Couldn't load that conversation."))
      .finally(() => setParams({}, { replace: true }));
  }, [params, conversationId, setConversation, setParams]);

  /* ---------------- voice output ---------------- */
  const listenRef = useRef<() => void>(() => {});
  const speech = useSpeechOutput({
    serverTts: voiceCfg.serverTts,
    rate: settings.speechRate,
    voiceNames: settings.voiceNames,
    serverVoices: settings.serverVoices,
    onEnd: () => {
      // Hands-free: after the answer is spoken, listen for the follow-up.
      if (settings.handsFree && lastInputWasVoice.current) setTimeout(() => listenRef.current(), 350);
    },
  });

  /* ---------------- ask ---------------- */
  const ask = useCallback(
    async (text: string, viaVoice = false) => {
      const q = text.trim();
      if (!q || busy) return;
      let docId = manual?.id;
      if (needPick) {
        // The first answer must be the company; accept it typed / spoken as well as tapped.
        const m = matchManual(q, readyDocs);
        if (!m) return setNotice(PICK[detectLang(q) ?? convLang].title);
        setManualId(m.doc.id);
        docId = m.doc.id;
        if (m.rest < 3) return setInput(""); // just the company name, no question yet
      }
      lastInputWasVoice.current = viaVoice;
      speech.stop();
      setNotice(null);
      setInput("");
      const guess = fixedLang ?? detectLang(q) ?? convLang;
      const userTmp: ChatMessage = { id: uid(), role: "user", content: q, lang: detectLang(q) ?? "en", createdAt: new Date().toISOString() };
      const botTmp: ChatMessage = { id: uid(), role: "assistant", content: UI[guess].thinking, lang: guess, createdAt: "", pending: true };
      setMessages((m) => [...m, userTmp, botTmp]);
      setBusy(true);
      const abort = new AbortController();
      abortRef.current = abort;
      const voice: { s: ReturnType<typeof speech.begin> | null } = { s: null };
      try {
        // Show the answer word-by-word as it streams in (repaint at most once per frame),
        // and start speaking finished sentences while the rest is still being written.
        const speakIt = settings.autoSpeak || viaVoice;
        let lang: Lang = guess;
        let streamed = "";
        let spokenUpTo = 0;
        let frame = 0;
        const feedVoice = (final: boolean) => {
          const rest = streamed.slice(spokenUpTo);
          const cut = final ? rest.length : completeSentenceEnd(rest);
          if (!cut) return;
          spokenUpTo += cut;
          const sayable = speakableText(rest.slice(0, cut));
          if (!sayable) return;
          voice.s ??= speech.begin(botTmp.id, lang);
          voice.s.push(sayable);
        };
        const res = await api.chatStream(
          q,
          conversationId,
          docId,
          fixedLang,
          {
            lang: (l) => (lang = l),
            token: (piece) => {
              streamed += piece;
              if (speakIt) feedVoice(false);
              if (frame) return;
              frame = requestAnimationFrame(() => {
                frame = 0;
                const text = streamed;
                setMessages((m) => m.map((x) => (x.id === botTmp.id ? { ...x, pending: false, lang, content: text } : x)));
              });
            },
          },
          abort.signal,
        );
        if (frame) cancelAnimationFrame(frame);
        setConversationId(res.conversationId);
        setMessages((m) => [...m.filter((x) => x.id !== userTmp.id && x.id !== botTmp.id), res.userMessage, res.assistantMessage]);
        if (speakIt) {
          lang = res.assistantMessage.lang;
          feedVoice(true);
          voice.s?.rename(res.assistantMessage.id);
          voice.s?.end();
        }
      } catch (e: any) {
        voice.s?.end();
        if (abort.signal.aborted) return; // user started a new chat; nothing to show
        setMessages((m) =>
          m.map((x) => (x.id === botTmp.id ? { ...x, pending: false, error: true, content: e.message || "Something went wrong." } : x)),
        );
      } finally {
        setBusy(false);
        textRef.current?.focus();
      }
    },
    [busy, conversationId, convLang, fixedLang, manual, needPick, readyDocs, setConversationId, setManualId, setMessages, settings.autoSpeak, speech],
  );

  /* ---------------- voice input ---------------- */
  const mic = useSpeechInput({
    serverStt: voiceCfg.serverStt,
    onFinal: (text) => void ask(text, true),
    onError: (msg) => setNotice(msg),
    // Silence: in a hands-free loop just pause quietly; otherwise give a hint.
    onNoSpeech: () => setNotice(lastInputWasVoice.current && settings.handsFree ? "Conversation paused. Tap the mic to continue." : "I didn't hear anything. Tap the mic and try again."),
  });
  listenRef.current = () => {
    if (mic.state === "idle" && !busy) void mic.start(convLang, !!fixedLang);
  };

  const toggleMic = () => {
    if (mic.state === "listening") return mic.stop();
    if (mic.state !== "idle") return;
    speech.stop(); // interrupt playback
    setNotice(null);
    void mic.start(convLang, !!fixedLang);
  };

  /* ---------------- misc ---------------- */
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);

  // Keep following the answer while it streams in.
  const lastLen = messages[messages.length - 1]?.content.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (busy && el && el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
  }, [lastLen, busy]);

  useEffect(() => {
    const t = textRef.current;
    if (!t) return;
    t.style.height = "0px";
    t.style.height = Math.min(160, t.scrollHeight) + "px";
  }, [input]);

  const newChat = () => {
    abortRef.current?.abort(); // cancel an answer that is still streaming
    speech.stop();
    mic.cancel();
    setConversation(undefined, []);
    setNotice(null);
    textRef.current?.focus();
  };

  const pickManual = (id: string) => {
    if (id === manual?.id) return;
    // A conversation stays with one manual, so switching company starts a fresh chat.
    if (messages.length) newChat();
    setManualId(id);
    textRef.current?.focus();
  };

  const listening = mic.state === "listening";
  const transcribing = mic.state === "transcribing";

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5 sm:px-6">
        <AssistantAvatar className="size-9" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">AI Assistant</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-slate-500">
            {manual ? (
              <>
                <span className="inline-block size-1.5 rounded-full bg-emerald-500" />
                <span className="truncate">{label(manual)}</span>
                <span className="hidden sm:inline">· {fixedLang ? `answers in ${LANGS.find((l) => l.code === fixedLang)?.label ?? fixedLang}` : "auto-detects English, हिन्दी, ગુજરાતી"}</span>
              </>
            ) : needPick ? (
              <>
                <span className="inline-block size-1.5 rounded-full bg-amber-500" />
                <span className="truncate">Choose a manual to start · {readyDocs.length} available</span>
              </>
            ) : processingDoc ? (
              <>Indexing {processingDoc.company || processingDoc.name}… {processingDoc.progress}%</>
            ) : (
              <>No manual indexed yet</>
            )}
          </p>
        </div>
        {manual && readyDocs.length > 1 && (
          <Select
            value={manual.id}
            onValueChange={pickManual}
            options={readyDocs.map((d) => ({ value: d.id, label: label(d) }))}
            icon={<Building2 className="size-3.5 text-slate-400" />}
            className="hidden h-8 max-w-52 text-xs md:inline-flex"
          />
        )}
        <Select
          value={settings.language}
          onValueChange={(v) => updateSettings({ language: v as Settings["language"] })}
          options={[
            { value: "auto", label: "Auto" },
            { value: "en", label: "English" },
            { value: "hi", label: "हिन्दी" },
            { value: "gu", label: "ગુજરાતી" },
          ]}
          icon={<Languages className="size-3.5 text-slate-400" />}
          className="h-8 w-auto text-xs"
        />
        <Tip label={settings.autoSpeak ? "Auto-speak answers: on" : "Auto-speak answers: off"}>
          <Button variant={settings.autoSpeak ? "soft" : "ghost"} size="icon" onClick={() => updateSettings({ autoSpeak: !settings.autoSpeak })}>
            {settings.autoSpeak ? <Volume2 /> : <VolumeX />}
          </Button>
        </Tip>
        <Tip label={settings.handsFree ? "Hands-free conversation: on" : "Hands-free conversation: off"}>
          <Button variant={settings.handsFree ? "soft" : "ghost"} size="icon" onClick={() => updateSettings({ handsFree: !settings.handsFree })}>
            <Headphones />
          </Button>
        </Tip>
        <Button variant="outline" size="sm" onClick={newChat}>
          <Plus /> <span className="hidden sm:inline">New chat</span>
        </Button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6">
          {/* Welcome */}
          <div className="flex gap-3">
            <AssistantAvatar />
            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3.5 shadow-xs">
              <p lang={convLang} className="text-[15px] font-semibold text-slate-900">
                {WELCOME[convLang].title}
              </p>
              <p lang={convLang} className="mt-0.5 text-[15px] text-slate-600">
                {WELCOME[convLang].body}
              </p>
              <div className="mt-3 space-y-1 border-t border-slate-100 pt-3">
                {LANGS.filter((l) => l.code !== convLang).map((l) => (
                  <p key={l.code} lang={l.code} className="text-[13px] text-slate-500">
                    {WELCOME[l.code].title} {WELCOME[l.code].body}
                  </p>
                ))}
              </div>
            </div>
          </div>

          {/* First question of the chat: which company's manual? */}
          {readyDocs.length > 1 && (needPick || messages.length === 0) && (
            <div className="flex gap-3">
              <AssistantAvatar />
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3.5 shadow-xs">
                <p lang={convLang} className="text-[15px] font-semibold text-slate-900">
                  {PICK[convLang].title}
                </p>
                <p lang={convLang} className="mt-0.5 text-sm text-slate-600">
                  {PICK[convLang].body}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {readyDocs.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => pickManual(d.id)}
                      aria-pressed={d.id === manual?.id}
                      className={cn(
                        "flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                        d.id === manual?.id
                          ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100"
                          : "border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/50",
                      )}
                    >
                      <Building2 className={cn("size-4 shrink-0", d.id === manual?.id ? "text-brand-600" : "text-slate-400")} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{label(d)}</span>
                        <span className="block truncate text-[11px] text-slate-500">{groupSummary(d, documents)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!readyDocs.length && !processingDoc && (
            <div className="ml-11 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <span className="flex items-center gap-2">
                <BookOpen className="size-4" /> Upload the manual first so I can answer from it.
              </span>
              <Link to="/knowledge">
                <Button size="sm">Upload PDF</Button>
              </Link>
            </div>
          )}

          {messages.map((m) => (
            <MessageView
              key={m.id}
              message={m}
              playState={speech.state}
              isActive={speech.activeId === m.id}
              onPlay={() => speech.speak(m.id, m.content, m.lang)}
              onPause={speech.pause}
              onResume={speech.resume}
              onStop={speech.stop}
              onOpenSource={setPreview}
              fallbackDoc={manual ? { id: manual.id, name: label(manual) } : undefined}
            />
          ))}
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200 bg-white px-4 pb-4 pt-3 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {(notice || speech.warning) && (
            <div className="mb-2 flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span>{notice || speech.warning}</span>
              <button
                className="cursor-pointer"
                onClick={() => {
                  setNotice(null);
                  speech.clearWarning();
                }}
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          <div
            className={cn(
              "rounded-2xl border bg-white shadow-sm transition-colors",
              listening ? "border-brand-300 ring-4 ring-brand-100" : "border-slate-200 focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-50",
            )}
          >
            {listening || transcribing ? (
              <div className="flex min-h-[52px] items-center gap-3 px-4 py-3">
                {listening ? <LevelBars level={mic.level} /> : <Loader2 className="size-4 animate-spin text-brand-600" />}
                <p className="min-w-0 flex-1 truncate text-[15px] text-slate-700">
                  {transcribing ? (
                    <span className="text-slate-500">Recognising speech…</span>
                  ) : mic.interim ? (
                    mic.interim
                  ) : mic.hearing ? (
                    <span className="text-slate-700">Listening… pause when you're done</span>
                  ) : (
                    <span className="text-slate-500">{UI[convLang].listening} — speak in English, हिन्दी or ગુજરાતી</span>
                  )}
                </p>
                {listening && (
                  <Button variant="ghost" size="sm" onClick={mic.cancel}>
                    Cancel
                  </Button>
                )}
              </div>
            ) : (
              <textarea
                ref={textRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                placeholder={needPick ? PICK[convLang].title : UI[detectLang(input) ?? convLang].placeholder + "  (English · हिन्दी · ગુજરાતી)"}
                className="block max-h-40 min-h-[52px] w-full resize-none bg-transparent px-4 py-3.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            )}

            <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
              <span className="pl-1.5 text-[11px] text-slate-400">
                {listening
                  ? "Sends automatically when you stop speaking · tap ■ to send now"
                  : settings.handsFree
                    ? "Enter to send · 🎙 Hands-free: tap the mic once, then just talk"
                    : "Enter to send · Shift+Enter for new line"}
              </span>
              <div className="flex items-center gap-1.5">
                <Tip label={listening ? "Stop & send" : "Ask by voice"}>
                  <button
                    onClick={toggleMic}
                    disabled={busy || transcribing || !mic.supported}
                    className={cn(
                      "relative flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      listening ? "bg-red-500 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                    aria-label="Microphone"
                  >
                    {listening && <span className="animate-pulse-ring absolute inset-0 rounded-full bg-red-400" />}
                    {listening ? <Square className="relative size-3.5 fill-current" /> : <Mic className="size-4" />}
                  </button>
                </Tip>
                <Tip label="Send query">
                  <Button
                    size="sm"
                    className="h-9 rounded-full px-4"
                    onClick={() => ask(input)}
                    disabled={busy || listening || transcribing || !input.trim()}
                  >
                    {busy ? <Loader2 className="animate-spin" /> : <ArrowUp />}
                    Send
                  </Button>
                </Tip>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PDF page preview */}
      <Sheet
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        title={
          <span className="flex items-center gap-2">
            <FileText className="size-4 text-red-500" /> {preview?.docName} — Page {preview?.page}
          </span>
        }
        description="Verify the answer against the original manual page."
      >
        {preview && (
          <>
            <iframe
              key={`${preview.docId}-${preview.page}`}
              title="Source page"
              src={api.documentFileUrl(preview.docId, preview.page)}
              className="min-h-0 w-full flex-1 bg-slate-50"
            />
            <div className="flex justify-end border-t border-slate-100 px-5 py-2.5">
              <a href={api.documentFileUrl(preview.docId, preview.page)} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">
                  <ExternalLink /> Open in new tab
                </Button>
              </a>
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}

function LevelBars({ level }: { level: number }) {
  return (
    <span className="flex h-5 items-center gap-[3px]">
      {[0.6, 1, 0.8, 1, 0.6].map((m, i) => (
        <span
          key={i}
          className="animate-bar w-[3px] rounded-full bg-red-500"
          style={{ height: `${Math.max(30, Math.min(100, (0.35 + level) * m * 100))}%`, animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  );
}
