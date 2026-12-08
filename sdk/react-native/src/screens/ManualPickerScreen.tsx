import React, { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { OpenedSite } from "@docvoice/core";
import { useDocVoice } from "../context";
import { useManuals } from "../hooks/useManuals";
import { message } from "../hooks/useAuth";
import { Button, ErrorBanner } from "../components/ui";

export interface ManualPickerScreenProps {
  opened: OpenedSite;
  /** The manual is saved on the session; `opened.session.docId` holds the choice (null: all manuals). */
  onPicked: (opened: OpenedSite) => void;
  /** Back to the site picker. */
  onBack: () => void;
}

/**
 * "Which manual?": shown after the site, before the chat. The manual used last time at this
 * site (or the site's usual one, for a new conversation) is marked and listed first.
 */
export function ManualPickerScreen({ opened, onPicked, onBack }: ManualPickerScreenProps) {
  const { client, theme, strings } = useDocVoice();
  const c = theme.colors;
  const { manuals, loading, error: loadError, reload } = useManuals();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = opened.session.docId;
  // "All manuals" counts as a choice only if an earlier conversation used it.
  const isCurrent = (id: string | null) => id === current && (id !== null || opened.resumed);
  const hint = opened.resumed ? strings.lastUsed : strings.usualAtSite;

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const pick = async (docId: string | null) => {
    if (saving !== null) return;
    setSaving(docId ?? "");
    setError(null);
    try {
      const session = docId === current ? opened.session : await client.sessions.setManual(opened.session.id, docId);
      onPicked({ ...opened, session });
    } catch (e) {
      setError(message(e));
      setSaving(null);
    }
  };

  // The current choice first, then the rest in server order; "All manuals" last unless it is the current choice.
  const options = [
    ...manuals.map((m) => ({
      id: m.id as string | null,
      label: m.name,
      detail: [m.manufacturer ?? m.company, `${m.pages} ${strings.pages}`, m.drawings ? strings.withDrawings : ""].filter(Boolean).join(" · "),
    })),
    { id: null, label: strings.allManuals, detail: strings.allManualsDetail },
  ].sort((a, b) => Number(isCurrent(b.id)) - Number(isCurrent(a.id)));

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[s.header, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel={strings.sites}>
          <Text style={{ color: c.primary, fontSize: 16, fontWeight: "600" }}>‹ {strings.sites}</Text>
        </Pressable>
        <Text style={[s.siteName, { color: c.text, fontFamily: theme.fontFamily }]} numberOfLines={1}>
          {opened.site.name}
        </Text>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={[s.title, { color: c.text, fontFamily: theme.fontFamily }]}>{strings.manualTitle}</Text>
        <Text style={{ color: c.muted, fontSize: 15 }}>{strings.manualSubtitle}</Text>
        <ErrorBanner text={error ?? loadError} onClose={() => setError(null)} />
        {loading ? (
          <ActivityIndicator color={c.muted} style={{ marginTop: 24 }} />
        ) : (
          <>
            {options.map((o) => {
              const on = isCurrent(o.id);
              return (
                <Pressable
                  key={o.id ?? "all"}
                  testID={o.id ? `dv-manual-${o.id}` : "dv-manual-all"}
                  onPress={() => pick(o.id)}
                  disabled={saving !== null}
                  style={({ pressed }) => [
                    s.option,
                    { borderColor: on ? c.primary : c.border, backgroundColor: pressed || on ? c.citation : c.surface, borderRadius: theme.radius - 4 },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, busy: saving === (o.id ?? "") }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: c.text, fontSize: 16, fontWeight: "600", fontFamily: theme.fontFamily }}>{o.label}</Text>
                    <Text style={{ color: c.muted, fontSize: 13 }}>{o.detail}</Text>
                    {on ? <Text style={{ color: c.primary, fontSize: 12, fontWeight: "700" }}>{hint}</Text> : null}
                  </View>
                  {saving === (o.id ?? "") ? <ActivityIndicator color={c.primary} /> : <Text style={{ color: c.muted, fontSize: 20 }}>›</Text>}
                </Pressable>
              );
            })}
            {loadError ? <Button variant="ghost" title={strings.retry} onPress={reload} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  siteName: { flex: 1, fontSize: 18, fontWeight: "700" },
  body: { padding: 20, gap: 10 },
  title: { fontSize: 26, fontWeight: "700" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, padding: 14 },
});
