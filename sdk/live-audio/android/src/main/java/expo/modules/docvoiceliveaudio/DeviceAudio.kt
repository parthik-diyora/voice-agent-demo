package expo.modules.docvoiceliveaudio

import android.media.audiofx.AcousticEchoCanceler
import android.os.Build

/** What this device's audio can do for a live call. */
internal object DeviceAudio {
  /** Android emulators: their audio goes through the computer's speaker and microphone. */
  val isEmulator: Boolean by lazy {
    val b = Build.FINGERPRINT + Build.HARDWARE + Build.PRODUCT + Build.MODEL
    listOf("generic", "emulator", "ranchu", "goldfish", "sdk_gphone", "google_sdk", "Android SDK built for").any { b.contains(it) }
  }

  /**
   * The phone takes the reply's own voice out of the microphone. Emulators list a software echo
   * canceller, but it cannot match the computer's speaker and microphone.
   */
  fun echoCancelling(): Boolean = AcousticEchoCanceler.isAvailable() && !isEmulator
}
