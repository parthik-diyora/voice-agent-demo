package expo.modules.docvoiceliveaudio

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LiveAudioModule : Module() {
  private var engine: LiveAudioEngine? = null

  override fun definition() = ModuleDefinition {
    Name("DocVoiceLiveAudio")

    Events("onMicData", "onPlaybackEnd", "onInterruption")

    /** Open the microphone and the speaker. The RECORD_AUDIO permission must already be granted. */
    AsyncFunction("start") {
      if (engine != null) return@AsyncFunction null
      val context = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "The app is not ready", null)
      val e = LiveAudioEngine(
        context,
        onMic = { data, level -> sendEvent("onMicData", mapOf("data" to data, "level" to level)) },
        onPlaybackEnd = { sendEvent("onPlaybackEnd", mapOf<String, Any>()) },
        onInterruption = { reason -> sendEvent("onInterruption", mapOf("reason" to reason)) },
      )
      try {
        e.start()
      } catch (err: Exception) {
        e.stop()
        throw CodedException("ERR_AUDIO_START", err.message ?: "Audio could not start", err)
      }
      engine = e
    }

    Function("stop") {
      engine?.stop()
      engine = null
    }

    /** Queue 16 kHz mono 16-bit PCM for playback. */
    Function("play") { data: ByteArray ->
      engine?.play(data)
    }

    /** Drop all queued and playing audio now (the user talked over the reply). */
    Function("flush") {
      engine?.flush()
    }

    Function("setMuted") { muted: Boolean ->
      engine?.muted = muted
    }

    Function("isActive") {
      engine != null
    }

    /**
     * Whether the phone can take the reply's own voice out of the microphone. Without it the
     * microphone hears the reply and talking over it cannot work (see DeviceAudio).
     */
    Function("echoCancelling") {
      DeviceAudio.echoCancelling()
    }

    OnDestroy {
      engine?.stop()
      engine = null
    }
  }
}
