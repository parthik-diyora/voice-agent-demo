import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { useDocVoice } from "../context";

export function Button({
  title, onPress, disabled, busy, variant = "primary", style, testID,
}: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean; variant?: "primary" | "ghost" | "danger"; style?: ViewStyle; testID?: string }) {
  const { theme } = useDocVoice();
  const c = theme.colors;
  const bg = variant === "primary" ? c.primary : variant === "danger" ? c.danger : "transparent";
  const fg = variant === "ghost" ? c.primary : c.onPrimary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, borderRadius: theme.radius, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === "ghost" && { borderWidth: 1, borderColor: c.border },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, { color: fg, fontFamily: theme.fontFamily }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { theme } = useDocVoice();
  const c = theme.colors;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={[s.label, { color: c.muted, fontFamily: theme.fontFamily }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[s.input, { borderColor: c.border, backgroundColor: c.surface, color: c.text, borderRadius: theme.radius - 4, fontFamily: theme.fontFamily }, props.style]}
      />
    </View>
  );
}

export function ErrorBanner({ text, onClose }: { text: string | null; onClose?: () => void }) {
  const { theme } = useDocVoice();
  if (!text) return null;
  return (
    <Pressable onPress={onClose} style={[s.error, { borderRadius: theme.radius - 4 }]} accessibilityRole="alert">
      <Text style={{ color: theme.colors.danger, flex: 1, fontFamily: theme.fontFamily }}>{text}</Text>
      {onClose ? <Text style={{ color: theme.colors.danger, fontWeight: "700" }}>×</Text> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 16, fontWeight: "600" },
  label: { fontSize: 13, fontWeight: "600" },
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 14, fontSize: 16 },
  error: { flexDirection: "row", gap: 8, backgroundColor: "#FEF2F2", padding: 12, borderWidth: 1, borderColor: "#FECACA" },
});
