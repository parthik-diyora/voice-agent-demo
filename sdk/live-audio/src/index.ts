// Call audio for DocVoice live voice: echo-cancelled microphone PCM out, interruptible PCM playback in.
// Both are 16 kHz, mono, 16-bit little-endian PCM. Native code: Android (a development build or
// a release build; Expo Go does not include it). On other platforms `liveAudio` is null.
import { requireOptionalNativeModule, type EventSubscription, type NativeModule } from "expo";

export const LIVE_SAMPLE_RATE = 16000;

type LiveAudioEvents = {
  /** 50 ms of microphone audio and its loudness, 0..1. Not sent while muted. */
  onMicData: (e: { data: Uint8Array; level: number }) => void;
  /** Everything queued with play() has been heard. */
  onPlaybackEnd: () => void;
  /** "focus_lost": a phone call or another app took the audio. "microphone_failed". */
  onInterruption: (e: { reason: string }) => void;
};

declare class LiveAudioModule extends NativeModule<LiveAudioEvents> {
  start(): Promise<void>;
  stop(): void;
  play(pcm: Uint8Array): void;
  flush(): void;
  setMuted(muted: boolean): void;
  isActive(): boolean;
  echoCancelling(): boolean;
}

const native = requireOptionalNativeModule<LiveAudioModule>("DocVoiceLiveAudio");

export interface LiveAudio {
  /** Open the microphone and speaker. Ask for the microphone permission first. */
  start(): Promise<void>;
  stop(): void;
  /** Queue reply audio. */
  play(pcm: Uint8Array): void;
  /** Stop playback now and drop what is queued. */
  flush(): void;
  setMuted(muted: boolean): void;
  /**
   * The phone removes the reply's own voice from the microphone (false on emulators and phones
   * without an echo canceller). Without it, talking over the reply cannot work reliably.
   */
  echoCancelling(): boolean;
  onMicData(listener: (pcm: Uint8Array, level: number) => void): EventSubscription;
  onPlaybackEnd(listener: () => void): EventSubscription;
  onInterruption(listener: (reason: string) => void): EventSubscription;
}

/** null when this build has no native live audio (Expo Go, web, iOS for now). */
export const liveAudio: LiveAudio | null = native
  ? {
      start: () => native.start(),
      stop: () => native.stop(),
      play: (pcm) => native.play(pcm),
      flush: () => native.flush(),
      setMuted: (m) => native.setMuted(m),
      // Older builds of the native module do not have it: assume a normal phone.
      echoCancelling: () => (typeof native.echoCancelling === "function" ? native.echoCancelling() : true),
      onMicData: (l) => native.addListener("onMicData", (e) => l(e.data, e.level)),
      onPlaybackEnd: (l) => native.addListener("onPlaybackEnd", () => l()),
      onInterruption: (l) => native.addListener("onInterruption", (e) => l(e.reason)),
    }
  : null;
