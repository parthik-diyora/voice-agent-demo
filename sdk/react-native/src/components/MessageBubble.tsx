import React, { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { parseCitations, type ChatSource } from "@docvoice/core";
import { useDocVoice } from "../context";
import type { ChatItem } from "../hooks/useChat";

export interface CitationPress {
  page: number;
  drawing: boolean;
  /** The matching source (document, snippet), when the answer listed one for this page. */
  source?: ChatSource;
}

interface Props {
  message: ChatItem;
  onCitationPress?: (c: CitationPress) => void;
  onSpeak?: () => void;
  speaking?: boolean;
}

/** One chat message. Answers get light formatting (bold, lists) and tappable page citations. */
export const MessageBubble = memo(function MessageBubble({ message: m, onCitationPress, onSpeak, speaking }: Props) {
  const { theme, strings } = useDocVoice();
  const c = theme.colors;
  const mine = m.role === "user";
  const writing = m.pending && m.role === "assistant";
  const sourceFor = (page: number, drawing: boolean) => m.sources?.find((x) => x.page === page && !!x.drawing === drawing);

  return (
    <View style={[s.row, mine ? s.right : s.left]}>
      <View
        style={[
          s.bubble,
          { borderRadius: theme.radius, backgroundColor: mine ? c.userBubble : c.assistantBubble },
          !mine && { borderWidth: 1, borderColor: c.border },
        ]}
      >
        {writing && !m.content ? (
          <ActivityIndicator color={c.muted} />
        ) : mine ? (
          <Text style={[s.text, { color: c.userText, fontFamily: theme.fontFamily }]}>{m.content}</Text>
        ) : (
          <Answer text={m.content} color={c.assistantText} chip={c.citation} accent={c.primary} font={theme.fontFamily} onCite={(page, drawing) => onCitationPress?.({ page, drawing, source: sourceFor(page, drawing) })} />
        )}
        {!mine && !m.pending && m.content && onSpeak ? (
          <Pressable onPress={onSpeak} hitSlop={8} style={s.speak} accessibilityRole="button" accessibilityLabel={speaking ? strings.stopSpeaking : strings.speak}>
            <Text style={{ color: c.primary, fontSize: 13, fontWeight: "600" }}>{speaking ? `■ ${strings.stopSpeaking}` : `🔊 ${strings.speak}`}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

/** Markdown-lite: **bold**, "- " / "1. " list lines, and [p. N] / [d. N] citation chips. */
function Answer({ text, color, chip, accent, font, onCite }: { text: string; color: string; chip: string; accent: string; font?: string; onCite: (page: number, drawing: boolean) => void }) {
  const lines = text.split("\n");
  return (
    <View style={{ gap: 4 }}>
      {lines.map((line, i) => {
        if (!line.trim()) return <View key={i} style={{ height: 4 }} />;
        const heading = /^#{1,4}\s+/.test(line);
        const body = line.replace(/^#{1,4}\s+/, "").replace(/^\s*[-*•]\s+/, "• ");
        return (
          <Text key={i} style={[s.text, { color, fontFamily: font }, heading && { fontWeight: "700" }]}>
            {inline(body, accent, chip, onCite)}
          </Text>
        );
      })}
    </View>
  );
}

function inline(line: string, accent: string, chip: string, onCite: (page: number, drawing: boolean) => void) {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  const pushText = (t: string) => {
    // **bold** spans
    t.split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
      if (!part) return;
      out.push(
        part.startsWith("**") && part.endsWith("**") ? (
          <Text key={key++} style={{ fontWeight: "700" }}>{part.slice(2, -2)}</Text>
        ) : (
          part
        ),
      );
    });
  };
  for (const c of parseCitations(line)) {
    pushText(line.slice(last, c.start));
    const drawing = c.kind === "drawing";
    c.pages.forEach((page) => {
      out.push(
        <Text key={key++} onPress={() => onCite(page, drawing)} suppressHighlighting style={{ color: accent, backgroundColor: chip, fontWeight: "600", fontSize: 13 }}>
          {` ${drawing ? "d" : "p"}.${page} `}
        </Text>,
      );
    });
    last = c.end;
  }
  pushText(line.slice(last));
  return out;
}

const s = StyleSheet.create({
  row: { paddingHorizontal: 12, marginVertical: 4, flexDirection: "row" },
  left: { justifyContent: "flex-start" },
  right: { justifyContent: "flex-end" },
  bubble: { maxWidth: "88%", paddingHorizontal: 14, paddingVertical: 10 },
  text: { fontSize: 15, lineHeight: 22 },
  speak: { marginTop: 8, alignSelf: "flex-start" },
});
