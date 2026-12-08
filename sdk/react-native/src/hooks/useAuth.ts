import { useCallback, useState } from "react";
import { DocVoiceError, type LoginInput } from "@docvoice/core";
import { useDocVoice } from "../context";

/** Sign-in state and actions. `status` is "loading" until the saved sign-in has been read. */
export function useAuth() {
  const { client, status, user } = useDocVoice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = useCallback(
    async (input: LoginInput) => {
      setBusy(true);
      setError(null);
      try {
        await client.auth.login(input);
        return true;
      } catch (e) {
        setError(message(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  const logout = useCallback(() => client.auth.logout(), [client]);

  return { status, user, login, logout, busy, error, clearError: () => setError(null) };
}

/** A message to show the user for any error the SDK throws. */
export function message(e: unknown): string {
  if (e instanceof DocVoiceError) {
    if (e.isNetwork) return "Could not reach the server. Check the connection and try again.";
    return e.message;
  }
  return (e as Error)?.message || "Something went wrong";
}
