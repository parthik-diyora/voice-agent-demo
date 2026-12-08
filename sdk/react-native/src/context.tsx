import React, { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createDocVoiceClient, type DocVoiceClient, type DocVoiceConfig, type User } from "@docvoice/core";
import { secureStorage } from "./storage";
import { mergeTheme, type DocVoiceTheme, type ThemeOverrides } from "./theme";
import { defaultStrings, type DocVoiceStrings } from "./strings";

export type AuthStatus = "loading" | "signed_in" | "signed_out";

interface DocVoiceContextValue {
  client: DocVoiceClient;
  status: AuthStatus;
  user: User | null;
  theme: DocVoiceTheme;
  strings: DocVoiceStrings;
}

const Ctx = createContext<DocVoiceContextValue | null>(null);

export interface DocVoiceProviderProps {
  /** Either a client you created, or the config to create one (sign-in is then kept in secure storage). */
  client?: DocVoiceClient;
  config?: DocVoiceConfig;
  theme?: ThemeOverrides;
  strings?: Partial<DocVoiceStrings>;
  children: ReactNode;
}

export function DocVoiceProvider({ client: given, config, theme, strings, children }: DocVoiceProviderProps) {
  const client = useMemo(() => {
    if (given) return given;
    if (!config) throw new Error("DocVoiceProvider needs a client or a config");
    return createDocVoiceClient({ storage: secureStorage(), ...config });
    // The client is created once; changing config later needs a new provider (key it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given]);

  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let live = true;
    const off = client.auth.onChange((s) => {
      setStatus(s.status);
      setUser(s.status === "signed_in" ? s.user : null);
    });
    client.auth.restore().then((u) => {
      if (!live) return;
      setUser(u);
      setStatus(u ? "signed_in" : "signed_out");
    });
    return () => {
      live = false;
      off();
    };
  }, [client]);

  const value = useMemo(
    () => ({ client, status, user, theme: mergeTheme(theme), strings: { ...defaultStrings, ...strings } }),
    // theme / strings objects are usually literals: compare their content
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, status, user, JSON.stringify(theme), JSON.stringify(strings)],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDocVoice(): DocVoiceContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDocVoice must be used inside <DocVoiceProvider>");
  return v;
}
