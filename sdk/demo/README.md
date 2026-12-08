# DocVoice demo app

An Expo app that shows the whole SDK: sign in → "which site are you at?" → "which manual?" → chat with streamed
answers, page citations, voice questions and spoken answers. The app itself is a few lines
([App.tsx](App.tsx)); everything else comes from `@docvoice/react-native`.

## Run it on the Android emulator

1. **Start the backend** with the SDK login turned on (in `server/.env` set `SDK_ACCESS_CODE`
   and `JWT_SECRET`, or pass them for one run):
   ```bash
   cd server
   SDK_ACCESS_CODE=demo123 JWT_SECRET=<any long random text> npm run dev
   ```
2. **Install and build the SDK** (once, and again after changing `sdk/core`):
   ```bash
   cd sdk
   npm install
   npm run build
   ```
3. **Start the emulator**, then let it reach the backend on this computer:
   ```bash
   cd sdk/demo
   npm run android:forward      # adb reverse tcp:4600 tcp:4600
   npm run android              # builds the app (with the live-call module) and opens it
   ```
   The first build takes several minutes (it needs JDK 17 and the Android SDK, both come with
   Android Studio). After that, `npx expo start` is enough until a native module changes.
   Newer Android versions (16 and later) block apps from `10.0.2.2`, so the demo uses
   `localhost` and the port forward. Run `android:forward` again after restarting the emulator.
4. Sign in with the shared password and any name, enter a site name, pick a manual, and ask a question.
5. Tap **● Talk** for a hands-free call. The emulator's microphone hears only silence, so try the
   call on a real phone (`adb reverse` works over USB too), or use **Type** in the call to hear
   spoken answers on the emulator.

Without a build, `npx expo start` and Expo Go still run everything except live calls.

## Use another server

Create `sdk/demo/.env` with the server address, for example the AWS deployment:

```
EXPO_PUBLIC_DOCVOICE_URL=https://docvoice.example.com
```

On a real phone use that HTTPS address, or your computer's LAN address (`http://192.168.x.x:4600`)
while developing. Restart `npm run android` after changing `.env`.
