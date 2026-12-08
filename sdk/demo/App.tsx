import { StatusBar } from "expo-status-bar";
import { Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { DocVoiceApp, DocVoiceProvider } from "@docvoice/react-native";

// Where the DocVoice server runs. Set EXPO_PUBLIC_DOCVOICE_URL in demo/.env, e.g. your AWS domain.
// Default: the server on this computer. The Android emulator reaches it through
// `npm run android:forward` (adb reverse); newer Android versions block 10.0.2.2 for apps.
const baseUrl = process.env.EXPO_PUBLIC_DOCVOICE_URL || "http://localhost:4600";

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#F8FAFC" }} edges={["top", "bottom"]}>
        <StatusBar style="dark" />
        <DocVoiceProvider config={{ baseUrl }}>
          <DocVoiceApp
            login={{
              header: (
                <View style={{ alignItems: "center", marginBottom: 12 }}>
                  <Text style={{ fontSize: 34 }}>🛗</Text>
                  <Text style={{ fontSize: 20, fontWeight: "700", color: "#4F46E5" }}>DocVoice Demo</Text>
                </View>
              ),
            }}
          />
        </DocVoiceProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
