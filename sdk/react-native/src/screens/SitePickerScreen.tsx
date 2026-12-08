import React, { useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from "react-native";
import type { OpenedSite, SiteListItem } from "@docvoice/core";
import { useDocVoice } from "../context";
import { useSiteResolver, useSiteSearch } from "../hooks/useSiteResolver";
import { useAuth } from "../hooks/useAuth";
import { Button, ErrorBanner, Field } from "../components/ui";

export interface SitePickerScreenProps {
  onOpened: (opened: OpenedSite) => void;
}

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** "Which site are you at?": type a name, or pick one of your sites. */
export function SitePickerScreen({ onOpened }: SitePickerScreenProps) {
  const { theme, strings, user } = useDocVoice();
  const { logout } = useAuth();
  const c = theme.colors;
  const [name, setName] = useState("");
  const { resolve, confirm, createNew, open, suggestions, dismissSuggestions, busy, error } = useSiteResolver(onOpened);
  const { sites, loading } = useSiteSearch(name);
  const submit = () => name.trim() && resolve(name);

  const renderSite = ({ item }: { item: SiteListItem }) => (
    <Pressable
      onPress={() => open(item)}
      style={({ pressed }) => [s.site, { borderColor: c.border, backgroundColor: pressed ? c.citation : c.surface, borderRadius: theme.radius - 4 }]}
      accessibilityRole="button"
    >
      <Text style={{ color: c.text, fontSize: 16, fontWeight: "600", fontFamily: theme.fontFamily }}>{item.name}</Text>
      <Text style={{ color: c.muted, fontSize: 13 }}>{item.visited && item.lastActiveAt ? `${strings.visitedOn}: ${when(item.lastActiveAt)}` : strings.otherSites}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <View style={s.top}>
        <Text style={{ color: c.muted, fontSize: 14, flex: 1 }} numberOfLines={1}>
          {user?.name}
        </Text>
        <Pressable onPress={logout} hitSlop={10} accessibilityRole="button">
          <Text style={{ color: c.primary, fontWeight: "600" }}>{strings.signOut}</Text>
        </Pressable>
      </View>
      <FlatList
        data={suggestions ? [] : sites}
        keyExtractor={(s) => s.id}
        renderItem={renderSite}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 8 }}>
            <Text style={[s.title, { color: c.text, fontFamily: theme.fontFamily }]}>{strings.siteTitle}</Text>
            <Text style={{ color: c.muted, fontSize: 15 }}>{strings.siteSubtitle}</Text>
            <ErrorBanner text={error} />
            <Field
              testID="dv-site-name"
              label=""
              placeholder={strings.sitePlaceholder}
              value={name}
              onChangeText={(t) => {
                setName(t);
                if (suggestions) dismissSuggestions();
              }}
              returnKeyType="go"
              onSubmitEditing={submit}
              autoCapitalize="words"
            />
            <Button testID="dv-site-continue" title={strings.continue} onPress={submit} disabled={!name.trim()} busy={busy && !suggestions} />
            {suggestions ? (
              <View style={[s.suggest, { borderColor: c.primary, borderRadius: theme.radius, backgroundColor: c.surface }]}>
                <Text style={{ color: c.text, fontWeight: "700", fontSize: 16 }}>{strings.didYouMean}</Text>
                {suggestions.candidates.map((cand) => (
                  <Pressable
                    key={cand.id}
                    onPress={() => confirm(cand)}
                    style={({ pressed }) => [s.site, { borderColor: c.border, backgroundColor: pressed ? c.citation : c.surface, borderRadius: theme.radius - 4 }]}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>{cand.name}</Text>
                    {cand.session ? <Text style={{ color: c.muted, fontSize: 13 }}>{`${strings.visitedOn}: ${when(cand.session.lastActiveAt)}`}</Text> : null}
                  </Pressable>
                ))}
                <Button variant="ghost" title={`${strings.noneOfThese} "${suggestions.typed}"`} onPress={() => createNew()} busy={busy} />
              </View>
            ) : sites.length ? (
              <Text style={{ color: c.muted, fontWeight: "700", marginTop: 8 }}>{name.trim() ? strings.otherSites : strings.recentSites}</Text>
            ) : loading ? (
              <ActivityIndicator color={c.muted} />
            ) : null}
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 12 },
  list: { padding: 20, gap: 8 },
  title: { fontSize: 26, fontWeight: "700" },
  site: { borderWidth: 1, padding: 14, gap: 2 },
  suggest: { borderWidth: 1, padding: 14, gap: 10 },
});
