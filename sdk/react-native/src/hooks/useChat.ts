import { useCallback, useEffect, useRef, useState } from "react";
import { DocVoiceError, type Lang, type Message } from "@docvoice/core";
import { useDocVoice } from "../context";
import { message as errorMessage } from "./useAuth";

/** A message on screen: saved ones, plus the question being asked and the answer being written. */
export type ChatItem = Message & { pending?: boolean };

const PAGE = 30;

/**
 * Conversation state for one session: the messages, sending with a streamed answer, stopping it,
 * and loading older messages.
 */
export function useChat(sessionId: string, initialMessages: Message[] = []) {
  const { client } = useDocVoice();
  const [messages, setMessages] = useState<ChatItem[]>(initialMessages);
  const [hasMore, setHasMore] = useState((initialMessages[0]?.seq ?? 1) > 1);
  const [streaming, setStreaming] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  /** Ask a question. Resolves to the answer, or null when it failed or was stopped (the question text is then still yours). */
  const send = useCallback(
    async (text: string, opts: { lang?: Lang; docId?: string } = {}): Promise<Message | null> => {
      const question = text.trim();
      if (!question || abort.current) return null;
      const now = new Date().toISOString();
      const ask: ChatItem = { id: `local-q-${now}`, seq: -2, role: "user", content: question, lang: opts.lang ?? "en", createdAt: now, pending: true };
      const draft: ChatItem = { id: `local-a-${now}`, seq: -1, role: "assistant", content: "", lang: opts.lang ?? "en", createdAt: now, pending: true };
      setMessages((m) => [...m, ask, draft]);
      setError(null);
      setStreaming(true);
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const r = await client.chat.stream(sessionId, question, {
          ...opts,
          signal: ctrl.signal,
          onLang: (lang) => setMessages((m) => m.map((x) => (x.id === draft.id ? { ...x, lang } : x))),
          onToken: (_piece, all) => setMessages((m) => m.map((x) => (x.id === draft.id ? { ...x, content: all } : x))),
        });
        setMessages((m) => m.map((x) => (x.id === ask.id ? r.userMessage : x.id === draft.id ? r.assistantMessage : x)));
        return r.assistantMessage;
      } catch (e) {
        // Nothing was saved on the server: take the turn off the screen.
        setMessages((m) => m.filter((x) => x.id !== ask.id && x.id !== draft.id));
        if (!(e instanceof DocVoiceError && e.isAborted)) setError(errorMessage(e));
        return null;
      } finally {
        abort.current = null;
        setStreaming(false);
      }
    },
    [client, sessionId],
  );

  /** Stop the answer being written. */
  const stop = useCallback(() => abort.current?.abort(), []);

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((m) => m.seq > 0);
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await client.sessions.messages(sessionId, { before: oldest.seq, limit: PAGE });
      setMessages((m) => [...older, ...m]);
      setHasMore(older.length === PAGE && (older[0]?.seq ?? 1) > 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingOlder(false);
    }
  }, [client, sessionId, messages, loadingOlder]);

  /** Fetch the latest messages again, e.g. after a live call added some. */
  const reload = useCallback(async () => {
    try {
      const latest = await client.sessions.messages(sessionId, { limit: PAGE });
      setMessages((m) => {
        const oldest = latest[0]?.seq ?? Infinity;
        // Keep older pages already loaded; replace everything from the newest page on.
        return [...m.filter((x) => x.seq > 0 && x.seq < oldest), ...latest];
      });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [client, sessionId]);

  return { messages, send, stop, streaming, loadOlder, reload, hasMore, loadingOlder, error, clearError: () => setError(null) };
}
