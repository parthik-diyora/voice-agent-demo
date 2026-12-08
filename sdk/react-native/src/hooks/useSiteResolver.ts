import { useCallback, useEffect, useRef, useState } from "react";
import type { OpenedSite, SiteCandidate, SiteListItem } from "@docvoice/core";
import { useDocVoice } from "../context";
import { message } from "./useAuth";

/**
 * The "which site are you at?" step. `resolve(name)` either opens a session (onOpened is called)
 * or fills `suggestions` for the user to pick from (`confirm`) or reject (`createNew`).
 */
export function useSiteResolver(onOpened: (opened: OpenedSite) => void) {
  const { client } = useDocVoice();
  const [suggestions, setSuggestions] = useState<{ typed: string; candidates: SiteCandidate[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(onOpened);
  opened.current = onOpened;

  const run = useCallback(async (call: () => Promise<OpenedSite | { match: "suggest"; candidates: SiteCandidate[] }>, typed: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await call();
      if (r.match === "suggest") setSuggestions({ typed, candidates: r.candidates });
      else {
        setSuggestions(null);
        opened.current(r);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    resolve: (name: string) => run(() => client.sites.resolve(name.trim()), name.trim()),
    confirm: (c: SiteCandidate) => run(() => client.sites.confirm(c.id, suggestions?.typed), suggestions?.typed ?? ""),
    createNew: () => suggestions && run(() => client.sites.createNew(suggestions.typed), suggestions.typed),
    /** Open a site from the list (already known, so no suggestions step). */
    open: (site: { id: string }) => run(() => client.sites.confirm(site.id), ""),
    dismissSuggestions: () => setSuggestions(null),
    suggestions,
    busy,
    error,
  };
}

/** Sites for the picker list, refreshed as the user types (debounced). */
export function useSiteSearch(query: string, delayMs = 250) {
  const { client } = useDocVoice();
  const [sites, setSites] = useState<SiteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      client.sites
        .search(query.trim(), ctrl.signal)
        .then(setSites)
        .catch(() => {})
        .finally(() => !ctrl.signal.aborted && setLoading(false));
    }, query ? delayMs : 0);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [client, query, delayMs]);
  return { sites, loading };
}
