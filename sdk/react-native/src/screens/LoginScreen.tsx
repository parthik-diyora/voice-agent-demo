import React, { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useDocVoice } from "../context";
import { useAuth } from "../hooks/useAuth";
import { Button, ErrorBanner, Field } from "../components/ui";

export interface LoginScreenProps {
  /** Shown above the form: your logo or app name. */
  header?: React.ReactNode;
  /** Ask for a phone number too (recommended when two users may have the same name). */
  askPhone?: boolean;
  /** Any stable id of this install. */
  deviceId?: string;
}

/** Shared password + name sign-in: everyone types the same password, and their own name. When it succeeds the provider switches to signed in. */
export function LoginScreen({ header, askPhone = true, deviceId }: LoginScreenProps) {
  const { theme, strings } = useDocVoice();
  const { login, busy, error, clearError } = useAuth();
  const [accessCode, setAccessCode] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [showCode, setShowCode] = useState(false);
  const c = theme.colors;
  const ready = accessCode.trim().length > 0 && name.trim().length >= 2;
  const submit = () => ready && login({ accessCode: accessCode.trim(), name: name.trim(), phone: phone.trim() || undefined, deviceId });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        {header}
        <View style={{ gap: 6 }}>
          <Text style={[s.title, { color: c.text, fontFamily: theme.fontFamily }]}>{strings.loginTitle}</Text>
          <Text style={{ color: c.muted, fontSize: 15, fontFamily: theme.fontFamily }}>{strings.loginSubtitle}</Text>
        </View>
        <ErrorBanner text={error} onClose={clearError} />
        <View>
          <Field testID="dv-access-code" label={strings.accessCode} value={accessCode} onChangeText={setAccessCode} secureTextEntry={!showCode} autoCapitalize="none" autoCorrect={false} returnKeyType="next" style={{ paddingRight: 64 }} />
          <Pressable onPress={() => setShowCode((v) => !v)} hitSlop={8} style={s.eye} accessibilityRole="button" testID="dv-show-password">
            <Text style={{ color: c.primary, fontWeight: "600" }}>{showCode ? strings.hidePassword : strings.showPassword}</Text>
          </Pressable>
        </View>
        <Field testID="dv-name" label={strings.yourName} value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" returnKeyType={askPhone ? "next" : "go"} onSubmitEditing={askPhone ? undefined : submit} />
        {askPhone ? (
          <Field testID="dv-phone" label={strings.phoneOptional} value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" returnKeyType="go" onSubmitEditing={submit} />
        ) : null}
        <Button testID="dv-sign-in" title={strings.signIn} onPress={submit} disabled={!ready} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 24, gap: 18, flexGrow: 1, justifyContent: "center" },
  title: { fontSize: 28, fontWeight: "700" },
  eye: { position: "absolute", right: 14, bottom: 0, height: 48, justifyContent: "center" },
});
