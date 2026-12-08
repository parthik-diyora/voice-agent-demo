import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, FlatList, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View,
} from "react-native";
import type { Lang, OpenedSite } from "@docvoice/core";
import { useDocVoice } from "../context";
import { useChat, type ChatItem } from "../hooks/useChat";
import { useVoice } from "../hooks/useVoice";
import { useManuals } from "../hooks/useManuals";
import { liveCallsSupported } from "../hooks/useLiveCall";
import { LiveCallScreen } from "./LiveCallScreen";
import { MessageBubble, type CitationPress } from "../components/MessageBubble";
import { OptionSheet } from "../components/OptionSheet";
import { ErrorBanner } from "../components/ui";

export interface ChatScreenProps {
  opened: OpenedSite;
  /** Back to the site picker. */
  onBack: () => void;
  /** Tapped page citation. Default: a sheet with the cited text. */
  onCitationPress?: (c: CitationPress) => void;
  /** Show the microphone button (needs speech-to-text on the server). Default true. */
  voice?: boolean;
  /** Show the live call button when this build and the server support it. Default true. */
  live?: boolean;
  /** In live calls, talking over an answer stops it. Default true. */
  liveBargeIn?: boolean;
  /** Open the live call as soon as the screen shows (when calls are available). Ending it shows the chat. Default false. */
  startInCall?: boolean;
}

const LANGS: { value: Lang | null; label: string }[] = [
  { value: null, label: "Auto" },
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "gu", label: "ગુજરાતી" },
];

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function ChatScreen({ opened, onBack, onCitationPress, voice: voiceOn = true, live: liveOn = true, liveBargeIn, startInCall = false }: ChatScreenProps) {
  const { client, theme, strings, user } = useDocVoice();
  const c = theme.colors;
  const session = opened.session;
  const chat = useChat(session.id, opened.messages);
  const voice = useVoice();
  const [text, setText] = useState("");
  const [lang, setLang] = useState<Lang | null>(user?.preferredLang ?? null);
  const [docId, setDocId] = useState<string | null>(session.docId);
  const { manuals } = useManuals();
  const [sheet, setSheet] = useState<"manual" | "lang" | null>(null);
  const [cited, setCited] = useState<CitationPress | null>(null);
  const [calling, setCalling] = useState(false);
  const [liveServer, setLiveServer] = useState(false);
  useEffect(() => {
    if (liveOn && liveCallsSupported) client.voice.config().then((v) => setLiveServer(!!v.live)).catch(() => {});
  }, [client, liveOn]);
  const canCall = liveOn && liveCallsSupported && liveServer;
  const autoCalled = useRef(false);
  useEffect(() => {
    if (startInCall && canCall && !autoCalled.current) {
      autoCalled.current = true;
      setCalling(true);
    }
  }, [startInCall, canCall]);
  /** End of a call (End, Close or Android back): show what was said in the chat. */
  const closeCall = () => {
    setCalling(false);
    void chat.reload();
  };
  const list = useRef<FlatList<ChatItem>>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const send = useCallback(async () => {
    const q = text.trim();
    if (!q) return;
    setText("");
    const answer = await chat.send(q, { lang: lang ?? undefined, docId: docId ?? undefined });
    if (!answer) setText((t) => t || q); // failed or stopped: give the question back
  }, [chat, text, lang, docId]);

  const mic = useCallback(async () => {
    if (voice.state === "recording") {
      const said = await voice.stopRecording(lang ?? undefined);
      if (said) setText((t) => (t ? `${t} ${said}` : said));
    } else if (voice.state === "idle") await voice.startRecording();
  }, [voice, lang]);

  const pickManual = async (id: string | null) => {
    setDocId(id);
    await client.sessions.setManual(session.id, id).catch(() => {});
  };
  const pickLang = async (l: Lang | null) => {
    setLang(l);
    await client.me.update({ preferredLang: l }).catch(() => {});
  };

  const manualName = manuals.find((m) => m.id === docId)?.name ?? strings.allManuals;
  const langName = LANGS.find((l) => l.value === lang)?.label ?? "Auto";
  const error = chat.error ?? voice.error;
  const reversed = useMemo(() => [...chat.messages].reverse(), [chat.messages]);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[s.header, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel={strings.sites}>
          <Text style={{ color: c.primary, fontSize: 16, fontWeight: "600" }}>‹ {strings.sites}</Text>
        </Pressable>
        <Text style={[s.siteName, { color: c.text, fontFamily: theme.fontFamily }]} numberOfLines={1}>
          {opened.site.name}
        </Text>
        {canCall ? (
          <Pressable
            testID="dv-live"
            onPress={() => {
              voice.stopSpeaking();
              setCalling(true);
            }}
            disabled={chat.streaming}
            style={[s.liveBtn, { backgroundColor: c.primary, borderRadius: 999, opacity: chat.streaming ? 0.5 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel={strings.liveTitle}
          >
            <Text style={{ color: c.onPrimary, fontWeight: "700" }}>● {strings.liveStart}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={[s.chips, { borderColor: c.border }]}>
        {chip(`${strings.manual}: ${manualName}`, () => setSheet("manual"))}
        {chip(`${strings.language}: ${langName}`, () => setSheet("lang"))}
      </View>

      {/* Inverted: the newest message stays at the bottom while an answer grows. */}
      <FlatList
        ref={list}
        inverted
        data={reversed}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingVertical: 12 }}
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          <View style={{ paddingHorizontal: 16, gap: 10, marginBottom: 6 }}>
            {chat.hasMore ? (
              <Pressable onPress={chat.loadOlder} style={s.center}>
                {chat.loadingOlder ? <ActivityIndicator color={c.muted} /> : <Text style={{ color: c.primary, fontWeight: "600" }}>{strings.loadEarlier}</Text>}
              </Pressable>
            ) : null}
            <View style={[s.banner, { backgroundColor: c.citation, borderRadius: theme.radius - 4 }]}>
              <Text style={{ color: c.text, fontSize: 13 }}>
                {opened.resumed ? `${strings.continuingFrom} ${when(session.lastActiveAt)}` : strings.newConversation}
              </Text>
            </View>
            {!chat.messages.length ? <Text style={{ color: c.muted, textAlign: "center", marginTop: 24 }}>{strings.emptyChat}</Text> : null}
          </View>
        }
        renderItem={({ item }) => (
          <MessageBubble
            message={item}
            onCitationPress={onCitationPress ?? setCited}
            speaking={voice.speakingId === item.id}
            onSpeak={() => (voice.speakingId === item.id ? voice.stopSpeaking() : voice.speak(item.id, item.content, item.lang))}
          />
        )}
      />

      <View style={{ paddingHorizontal: 12 }}>
        <ErrorBanner text={error} onClose={() => (chat.clearError(), voice.clearError())} />
      </View>
      {voice.state !== "idle" ? (
        <Text style={{ color: voice.state === "recording" ? c.danger : c.muted, textAlign: "center", paddingTop: 6 }}>
          {voice.state === "recording" ? strings.listening : strings.transcribing}
        </Text>
      ) : null}
      <View style={[s.inputRow, { borderColor: c.border, backgroundColor: c.surface }]}>
        {voiceOn && voice.canRecord ? (
          <Pressable
            testID="dv-mic"
            onPress={mic}
            disabled={voice.state === "transcribing" || chat.streaming}
            style={[s.round, { backgroundColor: voice.state === "recording" ? c.danger : c.citation }]}
            accessibilityRole="button"
            accessibilityLabel="Microphone"
          >
            {voice.state === "transcribing" ? <ActivityIndicator color={c.primary} /> : <Text style={{ fontSize: 18 }}>{voice.state === "recording" ? "■" : "🎤"}</Text>}
          </Pressable>
        ) : null}
        <TextInput
          testID="dv-question"
          value={text}
          onChangeText={setText}
          placeholder={strings.askPlaceholder}
          placeholderTextColor={c.muted}
          multiline
          style={[s.input, { color: c.text, borderColor: c.border, borderRadius: theme.radius, fontFamily: theme.fontFamily }]}
        />
        <Pressable
          testID="dv-send"
          onPress={chat.streaming ? chat.stop : send}
          disabled={!chat.streaming && !text.trim()}
          style={[s.send, { backgroundColor: chat.streaming ? c.danger : c.primary, borderRadius: theme.radius, opacity: !chat.streaming && !text.trim() ? 0.5 : 1 }]}
          accessibilityRole="button"
        >
          <Text style={{ color: c.onPrimary, fontWeight: "700" }}>{chat.streaming ? strings.stop : strings.send}</Text>
        </Pressable>
      </View>

      <OptionSheet
        visible={sheet === "manual"}
        title={strings.manual}
        selected={docId}
        options={[{ value: null, label: strings.allManuals }, ...manuals.map((m) => ({ value: m.id as string | null, label: m.name, detail: `${m.company} · ${m.pages} pages` }))]}
        onSelect={pickManual}
        onClose={() => setSheet(null)}
      />
      <OptionSheet visible={sheet === "lang"} title={strings.language} selected={lang} options={LANGS} onSelect={pickLang} onClose={() => setSheet(null)} />

      <Modal visible={calling} animationType="slide" onRequestClose={closeCall}>
        {calling ? (
          <LiveCallScreen
            sessionId={session.id}
            title={opened.site.name}
            subtitle={manualName}
            lang={lang}
            bargeIn={liveBargeIn}
            onClose={closeCall}
          />
        ) : null}
      </Modal>

      <Modal visible={!!cited} transparent animationType="fade" onRequestClose={() => setCited(null)}>
        <Pressable style={s.backdrop} onPress={() => setCited(null)}>
          <View style={[s.card, { backgroundColor: c.surface, borderRadius: theme.radius }]}>
            <Text style={{ color: c.text, fontWeight: "700", fontSize: 16 }}>
              {cited?.drawing ? strings.drawingPage : strings.page} {cited?.page}
            </Text>
            {cited?.source ? <Text style={{ color: c.muted, fontSize: 13 }}>{cited.source.docName}</Text> : null}
            <Text style={{ color: c.text, fontSize: 14, lineHeight: 20 }}>{cited?.source?.snippet ?? ""}</Text>
            <Text style={{ color: c.primary, fontWeight: "600", alignSelf: "flex-end" }}>{strings.close}</Text>
          </View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );

  function chip(label: string, onPress: () => void) {
    return (
      <Pressable onPress={onPress} style={[s.chip, { borderColor: c.border, backgroundColor: c.surface }]} accessibilityRole="button">
        <Text style={{ color: c.text, fontSize: 13 }} numberOfLines={1}>
          {label} ▾
        </Text>
      </Pressable>
    );
  }
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  siteName: { flex: 1, fontSize: 18, fontWeight: "700" },
  liveBtn: { paddingHorizontal: 14, paddingVertical: 7 },
  chips: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, maxWidth: "60%" },
  center: { alignItems: "center", paddingVertical: 8 },
  banner: { paddingHorizontal: 12, paddingVertical: 8, alignSelf: "center" },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopWidth: 1 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, borderWidth: 1, minHeight: 46, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  send: { height: 46, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "center", padding: 24 },
  card: { padding: 18, gap: 8 },
});
