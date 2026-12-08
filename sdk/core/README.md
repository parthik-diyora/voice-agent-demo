# @docvoice/core

Client for the DocVoice AI backend: sign-in, sites, sessions, streamed answers and voice.
Plain TypeScript with no dependencies, so it runs in React Native (Expo or bare), browsers and Node.
The React Native hooks and screens (`@docvoice/react-native`) are built on it.

## Set up

```ts
import { createDocVoiceClient } from "@docvoice/core";
import * as SecureStore from "expo-secure-store";

export const docvoice = createDocVoiceClient({
  baseUrl: "https://docvoice.example.com",
  // Keeps the user signed in between app starts. The refresh token is a credential: use secure storage.
  storage: {
    getItem: SecureStore.getItemAsync,
    setItem: SecureStore.setItemAsync,
    removeItem: SecureStore.deleteItemAsync,
  },
});
```

Answers stream through React Native's `XMLHttpRequest` by default. Nothing else is needed.

## The flow

```ts
// 1. App start: is someone signed in?
const user = await docvoice.auth.restore();          // User | null

// 2. Sign in: the password everyone shares (SDK_ACCESS_CODE on the server) and the user's name (phone optional).
await docvoice.auth.login({ accessCode, name: "Ravi Patel" });

// 3. The user types the site they are at.
const r = await docvoice.sites.resolve("XYZ Building");
if (r.match === "suggest") {
  // A close but different name: ask "Did you mean ...?"
  //   picked one   -> await docvoice.sites.confirm(candidate.id, typedName)
  //   none of them -> await docvoice.sites.createNew(typedName)
} else {
  r.resumed;   // true when this continues their earlier conversation at this site
  r.messages;  // the latest messages, oldest first
}

// 4. Ask. The answer arrives piece by piece.
const result = await docvoice.chat.stream(session.id, "Lift shows E30, what do I check?", {
  onToken: (_piece, answerSoFar) => setAnswer(answerSoFar),
  signal: abortController.signal,                     // stop button / leaving the screen
});
result.assistantMessage.sources;                      // cited pages
```

| Area | Calls |
| --- | --- |
| `auth` | `restore()`, `login()`, `logout()`, `user`, `state`, `onChange(listener)`, `accessToken()` |
| `me` | `get()`, `update({ preferredLang })` |
| `manuals` | `list()`, `file(docId, page)` → `{ uri, headers }` for a PDF viewer |
| `sites` | `search(q)`, `resolve(name)`, `confirm(siteId, typedName)`, `createNew(name)` |
| `sessions` | `list()`, `get(id)`, `setManual(id, docId)`, `messages(id, { before, limit })` |
| `chat` | `send(sessionId, text)`, `stream(sessionId, text, { onToken, onLang, signal, lang, docId })` |
| `voice` | `config()`, `transcribe({ uri, name, type }, lang?)`, `synthesize(text, lang)` |
| helpers | `parseCitations(text)`, `speakableText(text)`, `completeSentenceEnd(text)` |

## Sign-in handling

Access tokens last 15 minutes and are refreshed before they expire. Calls made at the same
moment share one refresh. When the server rejects the refresh (expired, signed out elsewhere),
the saved sign-in is removed and `auth.onChange` reports `signed_out`. Send the user to the
login screen from that listener. When the device is offline the sign-in is kept.

## Errors

Every failure is a `DocVoiceError` with `status`, `code` and a message you can show the user:

- `e.isSignedOut`: show the login screen.
- `e.isNetwork`: offline or the server is down. Offer to retry.
- `e.isAborted`: you cancelled it.
- `code: "incomplete_stream"`: the connection dropped mid-answer. Ask again.

## Develop

```bash
npm install          # in sdk/
npm test -w core     # unit tests
DOCVOICE_TEST_URL=http://127.0.0.1:4600 DOCVOICE_TEST_CODE=<SDK_ACCESS_CODE> npm test -w core   # plus a live run
npm run build -w core
```
