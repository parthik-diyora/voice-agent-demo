import { useCallback, useEffect, useState } from "react";
import type { Manual } from "@docvoice/core";
import { useDocVoice } from "../context";
import { message } from "./useAuth";

/** The manuals a session can be answered from. */
export function useManuals() {
  const { client } = useDocVoice();
  const [manuals, setManuals] = useState<Manual[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setManuals(await client.manuals.list());
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { manuals, loading, error, reload };
}
