import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useDocVoice } from "../context";

export interface Option<T> {
  value: T;
  label: string;
  detail?: string;
}

/** A bottom sheet with a list of choices. */
export function OptionSheet<T>({
  visible, title, options, selected, onSelect, onClose,
}: { visible: boolean; title: string; options: Option<T>[]; selected?: T; onSelect: (v: T) => void; onClose: () => void }) {
  const { theme, strings } = useDocVoice();
  const c = theme.colors;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={strings.close} />
      <View style={[s.sheet, { backgroundColor: c.surface, borderTopLeftRadius: theme.radius * 1.5, borderTopRightRadius: theme.radius * 1.5 }]}>
        <Text style={[s.title, { color: c.text, fontFamily: theme.fontFamily }]}>{title}</Text>
        <ScrollView style={{ maxHeight: 420 }}>
          {options.map((o, i) => {
            const on = o.value === selected;
            return (
              <Pressable
                key={i}
                onPress={() => {
                  onSelect(o.value);
                  onClose();
                }}
                style={[s.option, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.citation : c.surface, borderRadius: theme.radius - 4 }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={{ color: c.text, fontSize: 16, fontWeight: on ? "700" : "500", fontFamily: theme.fontFamily }}>{o.label}</Text>
                {o.detail ? <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{o.detail}</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.4)" },
  sheet: { padding: 20, paddingBottom: 36, gap: 12 },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 4 },
  option: { borderWidth: 1, padding: 14, marginBottom: 8 },
});
