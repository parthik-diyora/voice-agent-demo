// App-wide state: settings (persisted), documents (polled while processing),
// and the active conversation (kept when navigating between pages).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import type { ChatMessage, DocumentRecord, Lang } from "./types";

export interface Settings {
  autoSpeak: boolean;
  handsFree: boolean;
  speechRate: number;
  voiceNames: Partial<Record<Lang, string>>;
  /** Chosen server (Sarvam) voice per language; unset = server default. */
  serverVoices: Partial<Record<Lang, string>>;
  /** Language of questions and answers; "auto" = detected from what the user says. */
  language: "auto" | Lang;
}

const DEFAULTS: Settings = { autoSpeak: true, handsFree: true, speechRate: 1, voiceNames: {}, serverVoices: {}, language: "auto" };

function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("docvoice.settings") || "{}") };
  } catch {
    return DEFAULTS;
  }
}

interface AppState {
  settings: Settings;
  updateSettings: (p: Partial<Settings>) => void;
  documents: DocumentRecord[];
  refreshDocuments: () => Promise<void>;
  docsLoaded: boolean;
  serverDown: boolean;
  conversationId?: string;
  messages: ChatMessage[];
  /** The manual (document id) the current chat is about; undefined = not chosen yet. */
  manualId?: string;
  setManualId: (id: string | undefined) => void;
  setConversation: (id: string | undefined, messages: ChatMessage[], manualId?: string) => void;
  setConversationId: (id: string | undefined) => void;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [manualId, setManualId] = useState<string | undefined>();
  const timer = useRef<number | undefined>(undefined);

  const updateSettings = useCallback((p: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...p };
      try {
        localStorage.setItem("docvoice.settings", JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const refreshDocuments = useCallback(async () => {
    try {
      const d = await api.documents();
      setDocuments(d);
      setServerDown(false);
    } catch {
      setServerDown(true);
    } finally {
      setDocsLoaded(true);
    }
  }, []);

  // Poll quickly while something is processing, slowly otherwise.
  const processing = documents.some((d) => !["ready", "failed"].includes(d.status));
  useEffect(() => {
    void refreshDocuments();
  }, [refreshDocuments]);
  useEffect(() => {
    window.clearInterval(timer.current);
    timer.current = window.setInterval(refreshDocuments, processing ? 1000 : serverDown ? 4000 : 15000);
    return () => window.clearInterval(timer.current);
  }, [processing, serverDown, refreshDocuments]);

  const setConversation = useCallback((id: string | undefined, msgs: ChatMessage[], manual?: string) => {
    setConversationId(id);
    setMessages(msgs);
    setManualId(manual);
  }, []);

  const value = useMemo<AppState>(
    () => ({
      settings,
      updateSettings,
      documents,
      refreshDocuments,
      docsLoaded,
      serverDown,
      conversationId,
      messages,
      manualId,
      setManualId,
      setConversation,
      setConversationId,
      setMessages,
    }),
    [settings, updateSettings, documents, refreshDocuments, docsLoaded, serverDown, conversationId, messages, manualId, setConversation],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
