import React, { useEffect, useRef, useState } from "react";
import {
  Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance,
} from "react-native";

/** A full-screen Modal draws under the Android status bar (edge to edge). */
const TOP_INSET = Platform.OS === "android" ? (StatusBar.currentHeight ?? 24) : 0;

/** The call transcript is plain text: drop markdown the model sometimes adds (**bold**, # headings). */
const plain = (t: string) => t.replace(/\*\*|__|`/g, "").replace(/^#+\s*/gm, "");
import type { Lang } from "@docvoice/core";
import { useDocVoice } from "../context";
import { useLiveCall, type LiveCallState } from "../hooks/useLiveCall";
import { ErrorBanner } from "../components/ui";

export interface LiveCallScreenProps {
  sessionId: string;
  /** Shown at the top: the site, and the manual answers come from. */
  title: string;
  subtitle?: string;
  /** null: detect the language from speech. */
  lang?: Lang | null;
  voice?: string;
  /** Talk over the answer to stop it. Default true. */
  bargeIn?: boolean;
  /** The call ended and the user left the screen. */
  onClose: () => void;
}

const ACCENT: Record<LiveCallState, string> = {
  idle: "#94A3B8",
  starting: "#94A3B8",
  reconnecting: "#F59E0B",
  listening: "", // theme primary
  hearing: "", // theme primary
  thinking: "#F59E0B",
  speaking: "#10B981",
  ended: "#94A3B8",
};

/**
 * A hands-free call: starts at once, listens all the time, answers aloud.
 * No buttons are needed to talk; the user just speaks, and can speak over an answer to stop it.
 */
export function LiveCallScreen({ sessionId, title, subtitle, lang, voice, bargeIn, onClose }: LiveCallScreenProps) {
  const { theme, strings } = useDocVoice();
  const c = theme.colors;
  const live = useLiveCall(sessionId, { lang, voice, bargeIn });
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    void live.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    live.end();
    onClose();
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  });

  const active = live.state !== "ended" && live.state !== "idle";
  const accent = ACCENT[live.state] || c.primary;
  const status =
    live.muted && active
      ? strings.liveMuted
      : {
          idle: strings.liveEnded,
          starting: strings.liveConnecting,
          reconnecting: strings.liveReconnecting,
          listening: strings.liveListening,
          hearing: strings.liveHearing,
          thinking: strings.liveThinking,
          speaking: live.bargeIn ? strings.liveSpeaking : strings.liveSpeakingNoBargeIn,
          ended: strings.liveEnded,
        }[live.state];

  const onOrb = () => {
    if (live.state === "speaking" || live.state === "thinking") live.interrupt();
    else if (!active) void live.start();
  };
  const submit = () => {
    if (!text.trim()) return;
    live.sendText(text);
    setText("");
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[s.header, { borderColor: c.border, backgroundColor: c.surface, paddingTop: 12 + TOP_INSET }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: "700", fontFamily: theme.fontFamily }} numberOfLines={1}>
            {title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={[s.dot, { backgroundColor: active ? "#10B981" : c.muted }]} />
            <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
              {strings.liveTitle}
              {subtitle ? ` · ${subtitle}` : ""}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1, justifyContent: "flex-end" }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {!live.turns.length && !live.partial ? (
          <Text style={{ color: c.muted, textAlign: "center", fontSize: 15, lineHeight: 22 }}>{live.bargeIn ? strings.liveHint : strings.liveHintNoBargeIn}</Text>
        ) : null}
        {live.turns.map((t) => (
          <View
            key={t.id}
            style={[
              s.bubble,
              t.role === "user"
                ? { alignSelf: "flex-end", backgroundColor: c.userBubble }
                : { alignSelf: "flex-start", backgroundColor: c.assistantBubble, borderColor: c.border, borderWidth: 1 },
              { borderRadius: theme.radius },
            ]}
          >
            <Text style={{ color: t.role === "user" ? c.userText : c.assistantText, fontSize: 15, lineHeight: 21 }}>
              {plain(t.text)}
              {t.cut ? " …" : ""}
            </Text>
          </View>
        ))}
        {live.partial ? (
          <View style={[s.bubble, { alignSelf: "flex-end", backgroundColor: c.citation, borderRadius: theme.radius }]}>
            <Text style={{ color: c.text, fontSize: 15, fontStyle: "italic" }}>{live.partial}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={{ paddingHorizontal: 16 }}>
        <ErrorBanner text={live.error} onClose={live.clearError} />
      </View>

      <View style={s.stage}>
        <Orb state={live.state} level={live.muted ? 0 : live.level} color={accent} onPress={onOrb} />
        <Text testID="dv-live-status" style={{ color: c.text, fontSize: 16, fontWeight: "600", marginTop: 14 }}>
          {status}
        </Text>
      </View>

      {typing && active ? (
        <View style={[s.typeRow, { borderColor: c.border, backgroundColor: c.surface }]}>
          <TextInput
            testID="dv-live-text"
            value={text}
            onChangeText={setText}
            placeholder={strings.askPlaceholder}
            placeholderTextColor={c.muted}
            onSubmitEditing={submit}
            returnKeyType="send"
            autoFocus
            style={[s.input, { color: c.text, borderColor: c.border, borderRadius: theme.radius }]}
          />
          <Pressable testID="dv-live-send" onPress={submit} style={[s.sendBtn, { backgroundColor: c.primary, borderRadius: theme.radius }]}>
            <Text style={{ color: c.onPrimary, fontWeight: "700" }}>{strings.send}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={s.controls}>
        {active ? (
          <>
            <RoundButton label={live.muted ? strings.liveUnmute : strings.liveMute} icon={live.muted ? "🔇" : "🎙"} onPress={live.toggleMute} testID="dv-live-mute" on={live.muted} />
            <RoundButton label={strings.liveEnd} icon="✕" onPress={close} danger testID="dv-live-end" />
            <RoundButton label={strings.liveType} icon="⌨" onPress={() => setTyping((v) => !v)} testID="dv-live-type" on={typing} />
          </>
        ) : (
          <>
            <RoundButton label={strings.liveAgain} icon="↻" onPress={() => void live.start()} testID="dv-live-again" />
            <RoundButton label={strings.close} icon="✕" onPress={onClose} testID="dv-live-close" />
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );

  function RoundButton({ label, icon, onPress, danger, on, testID }: { label: string; icon: string; onPress: () => void; danger?: boolean; on?: boolean; testID?: string }) {
    return (
      <Pressable testID={testID} onPress={onPress} style={s.roundWrap} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }}>
        <View style={[s.round, { backgroundColor: danger ? c.danger : on ? c.text : c.surface, borderColor: c.border }]}>
          <Text style={{ fontSize: 22, color: danger || on ? "#fff" : c.text }}>{icon}</Text>
        </View>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>{label}</Text>
      </Pressable>
    );
  }
}

/** The call's face: grows with the user's voice, breathes while thinking, ripples while speaking. */
function Orb({ state, level, color, onPress }: { state: LiveCallState; level: number; color: string; onPress: () => void }) {
  const voice = useRef(new Animated.Value(0)).current;
  const loop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Voice level only matters while the user may be talking.
    const v = state === "hearing" || state === "listening" ? Math.max(0, (level - 0.35) / 0.65) : 0;
    Animated.timing(voice, { toValue: v, duration: 90, useNativeDriver: true }).start();
  }, [level, state, voice]);

  useEffect(() => {
    loop.setValue(0);
    if (state !== "thinking" && state !== "speaking" && state !== "starting" && state !== "reconnecting") return;
    const a = Animated.loop(
      Animated.timing(loop, { toValue: 1, duration: state === "speaking" ? 1200 : 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    );
    a.start();
    return () => a.stop();
  }, [state, loop]);

  const breathe = loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 1] });
  const scale = Animated.multiply(breathe, voice.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }));
  const ring = loop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] });
  const ringOpacity = loop.interpolate({ inputRange: [0, 1], outputRange: [state === "speaking" ? 0.45 : 0, 0] });

  return (
    <Pressable testID="dv-live-orb" onPress={onPress} accessibilityRole="button" style={s.orbBox}>
      <Animated.View style={[s.orb, { backgroundColor: color, opacity: ringOpacity, transform: [{ scale: ring }] }]} />
      <Animated.View style={[s.orb, { backgroundColor: color, opacity: 0.22, transform: [{ scale: Animated.multiply(scale, 1.25) }] }]} />
      <Animated.View style={[s.orb, { backgroundColor: color, transform: [{ scale }] }]} />
    </Pressable>
  );
}

const ORB = 112;
const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bubble: { maxWidth: "85%", paddingHorizontal: 14, paddingVertical: 10 },
  stage: { alignItems: "center", paddingVertical: 18 },
  orbBox: { width: ORB * 1.8, height: ORB * 1.8, alignItems: "center", justifyContent: "center" },
  orb: { position: "absolute", width: ORB, height: ORB, borderRadius: ORB / 2 },
  typeRow: { flexDirection: "row", gap: 8, padding: 10, borderTopWidth: 1 },
  input: { flex: 1, borderWidth: 1, minHeight: 44, paddingHorizontal: 14, fontSize: 16 },
  sendBtn: { height: 44, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  controls: { flexDirection: "row", justifyContent: "center", gap: 36, paddingTop: 6, paddingBottom: 22 },
  roundWrap: { alignItems: "center" },
  round: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", borderWidth: 1 },
});
