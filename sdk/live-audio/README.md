# @docvoice/live-audio

The native part of DocVoice live voice calls: an Expo module that

- streams the microphone as 16 kHz mono 16-bit PCM, with the phone's echo cancelling, noise
  suppression and gain control on (so the answer playing on the loudspeaker is not picked up),
- plays PCM as it arrives, with a 400 ms buffer so network bursts do not break the voice up, and
  can drop everything queued within 20 ms (`flush()`), for when the user talks over an answer,
- on emulators uses plain media playback and a plain microphone instead of phone-call audio
  (the emulator's call-audio path garbles the voice on the computer speakers and cancels no echo),
- tells whether the phone really cancels echo (`echoCancelling()`: false on emulators and phones
  without an echo canceller), so talking over the answer is only used where it can work,
- routes audio to a headset or Bluetooth when one is connected, otherwise the loudspeaker.

`@docvoice/react-native` uses it through `useLiveCall`; apps do not call it directly.

```ts
import { liveAudio } from "@docvoice/live-audio";
// null in Expo Go, on web, and on iOS (not written yet)
await liveAudio?.start();               // after the microphone permission is granted
liveAudio?.onMicData((pcm, level) => …) // 50 ms of audio each time
liveAudio?.play(pcm);                   // queue reply audio
liveAudio?.flush();                     // stop now
liveAudio?.echoCancelling();            // can the user talk over the answer here?
liveAudio?.stop();
```

Needs a development or release build (`npx expo run:android`, EAS Build). Android 7+.
