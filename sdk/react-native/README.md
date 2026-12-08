# @docvoice/react-native

Ready-made screens and hooks for DocVoice AI in a React Native app: sign-in, "which site are you
at?", "which manual?", and a chat with answers that appear as they are written, page citations, voice questions
and spoken answers. Built on [`@docvoice/core`](../core/README.md). Targets Expo (SDK 58); a bare
React Native app needs the Expo modules installed (`npx install-expo-modules`).

## Install

```bash
npx expo install expo-audio expo-file-system expo-secure-store expo-speech expo-keep-awake expo-dev-client
npm install @docvoice/react-native
```

Live voice calls use a native module (`@docvoice/live-audio`, installed with the package), so the
app must be a development or release build (`npx expo run:android`, or EAS Build), not Expo Go.
In Expo Go everything else works and the live call button is hidden.

In `app.json`, add the microphone text to the plugins:

```json
"plugins": [
  ["expo-audio", { "microphonePermission": "Used to ask questions by voice." }],
  "expo-secure-store"
]
```

## The whole flow in one component

```tsx
import { DocVoiceProvider, DocVoiceApp } from "@docvoice/react-native";

export default function App() {
  return (
    <DocVoiceProvider config={{ baseUrl: "https://docvoice.example.com" }} theme={{ colors: { primary: "#0E7490" } }}>
      <DocVoiceApp />
    </DocVoiceProvider>
  );
}
```

`DocVoiceApp` shows the login screen, then the site picker, then the manual picker, then goes
straight into a live voice call (where the server and app build support it; otherwise the chat).
Ending the call shows the chat with what was said. The manual picker lists the manual used last
time at that site first; the choice is saved on the conversation and can be changed from the chat.
`askManual={false}` skips the manual picker (the last or usual manual is used), and
`chat={{ startInCall: false }}` opens the chat instead of the call. The chat has no
record-a-question mic button (the call replaces it); `chat={{ voice: true }}` brings it back. The sign-in is kept
in the device keychain, so the user stays signed in between app starts. The provider must sit
inside a safe area (for example `SafeAreaView` from `react-native-safe-area-context`).

## Fitting it into your own navigation

Use the screens on their own:

| Screen | Props |
| --- | --- |
| `LoginScreen` | `header?`, `askPhone?` (default true), `deviceId?` |
| `SitePickerScreen` | `onOpened(opened)`: navigate to the manual picker with it |
| `ManualPickerScreen` | `opened`, `onPicked(opened)` (the session now holds the chosen `docId`): navigate to the chat; `onBack` |
| `ChatScreen` | `opened`, `onBack`, `onCitationPress?` (default: a sheet with the cited text), `voice?`, `startInCall?` (open the live call at once) |

`useDocVoice().status` is `"loading" | "signed_in" | "signed_out"`. Show your login route when it
is `signed_out`. It switches by itself when a sign-in expires.

Or build your own screens with the hooks:

| Hook | Gives |
| --- | --- |
| `useAuth()` | `status`, `user`, `login({ accessCode, name, phone? })`, `logout()`, `busy`, `error` |
| `useSiteResolver(onOpened)` | `resolve(name)`, `suggestions`, `confirm(candidate)`, `createNew()`, `open(site)` |
| `useSiteSearch(query)` | `sites` (the user's own first), `loading` |
| `useManuals()` | `manuals`, `loading`, `error`, `reload()` |
| `useChat(sessionId, initialMessages)` | `messages`, `send(text, { lang, docId })`, `stop()`, `streaming`, `loadOlder()`, `hasMore`, `error` |
| `useVoice()` | `startRecording()`, `stopRecording(lang)` → text, `speak(id, text, lang)`, `stopSpeaking()`, `state`, `speakingId` |
| `useDocVoice()` | `client` (the full `@docvoice/core` client), `theme`, `strings`, `status`, `user` |

## Customizing

- `theme`: `colors` (primary, background, surface, text, muted, border, danger, bubble colors, citation), `radius`, `fontFamily`.
- `strings`: every text on the screens (see `src/strings.ts`). Pass the ones you want to change or translate.

## How voice works

- **Questions:** the app records with `expo-audio` and uploads the file to the server's speech-to-text
  (`/voice/stt`). The mic button only appears when the server has speech-to-text set up.
- **Answers:** "Read aloud" uses the server's voice when it has one (Sarvam: natural Hindi and
  Gujarati). Otherwise it uses the phone's voice (`expo-speech`).

## Live voice calls

The **● Talk** button in the chat header opens a hands-free call. There is nothing to press while
talking:

| The user… | The app… |
| --- | --- |
| starts talking | shows the words as they are recognized |
| pauses (0.6 s) | sends the question; shows "Checking the manual…" (silently) while it looks it up |
| listens | plays the answer as soon as its first sentence is ready, and shows the text |
| talks over the answer | stops it at once and answers the new question |
| pauses mid-question and goes on | treats both parts as one question |

The microphone stays open for the whole call with echo cancelling, so the answer playing on the
loudspeaker is not heard as the user talking. Headsets and Bluetooth are used when connected.
The call ends when the app goes to the background; the screen stays on during a call.
Questions and answers are saved in the conversation like typed ones.

- **Mute**, **End** and **Type** (ask by keyboard during the call) are at the bottom. Tapping the
  circle while it is speaking stops the answer.
- Talking over the answer stops it on phones with echo cancelling (almost all). On emulators and
  phones without it the microphone hears the answer itself, so there the answer plays to the end
  and the circle stops it; the screen says which. The Android emulator cannot test talking over.
- `ChatScreen` props: `live={false}` hides the button; `liveBargeIn={false}` / `{true}` forces
  talking over off or on (off suits loud machine rooms where noise would cut the answer off).
- Your own UI: `useLiveCall(sessionId, { lang, bargeIn })` gives `state` (`listening`, `hearing`,
  `thinking`, `speaking`…), `turns`, `partial`, `level`, `start()`, `end()`, `interrupt()`,
  `toggleMute()`, `sendText()`. `LiveCallScreen` is the ready-made screen.
- Android only for now: the iOS side of the native module is not written yet.
- The server needs `SARVAM_API_KEY`; see "Live voice calls" in the main README.
