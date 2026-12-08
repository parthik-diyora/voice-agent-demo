import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import type { OpenedSite } from "@docvoice/core";
import { useDocVoice } from "./context";
import { LoginScreen, type LoginScreenProps } from "./screens/LoginScreen";
import { SitePickerScreen } from "./screens/SitePickerScreen";
import { ManualPickerScreen } from "./screens/ManualPickerScreen";
import { ChatScreen, type ChatScreenProps } from "./screens/ChatScreen";

export interface DocVoiceAppProps {
  login?: LoginScreenProps;
  chat?: Pick<ChatScreenProps, "onCitationPress" | "voice" | "live" | "liveBargeIn" | "startInCall">;
  /** Ask "which manual?" after the site (default true). False: the site's last (or usual) manual is used; the chat can change it. */
  askManual?: boolean;
}

/**
 * The whole flow in one component: sign in -> which site? -> which manual? -> live voice call (ending it shows the chat).
 * Use the screens and hooks on their own instead to fit them into your app's navigation.
 */
export function DocVoiceApp({ login, chat, askManual = true }: DocVoiceAppProps) {
  const { status, theme } = useDocVoice();
  const [opened, setOpened] = useState<OpenedSite | null>(null);
  const [manualChosen, setManualChosen] = useState(false);
  const toSites = () => {
    setOpened(null);
    setManualChosen(false);
  };

  useEffect(() => {
    if (status === "signed_out") toSites();
  }, [status]);

  if (status === "loading")
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.background }}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  if (status === "signed_out") return <LoginScreen {...login} />;
  if (!opened) return <SitePickerScreen onOpened={setOpened} />;
  if (askManual && !manualChosen)
    return (
      <ManualPickerScreen
        opened={opened}
        onBack={toSites}
        onPicked={(o) => {
          setOpened(o);
          setManualChosen(true);
        }}
      />
    );
  return <ChatScreen key={opened.session.id} opened={opened} onBack={toSites} startInCall voice={false} {...chat} />;
}
