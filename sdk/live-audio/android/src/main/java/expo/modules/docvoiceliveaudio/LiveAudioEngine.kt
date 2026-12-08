package expo.modules.docvoiceliveaudio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.util.Log
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Full-duplex call audio: the microphone (echo-cancelled, so the reply playing on the speaker
 * is not heard back) and a playback queue that can be cut off at once when the user talks
 * over the reply. Both sides are 16 kHz mono 16-bit little-endian PCM.
 */
class LiveAudioEngine(
  context: Context,
  private val onMic: (ByteArray, Float) -> Unit,
  private val onPlaybackEnd: () -> Unit,
  private val onInterruption: (String) -> Unit,
) {
  companion object {
    private const val TAG = "DocVoiceLiveAudio"
    const val SAMPLE_RATE = 16000
    /** 50 ms of microphone audio per event. */
    private const val MIC_CHUNK_BYTES = SAMPLE_RATE * 2 / 20
    /** Playback is written 20 ms at a time, so flush() takes effect within 20 ms. */
    private const val PLAY_CHUNK_BYTES = SAMPLE_RATE * 2 / 50
    /**
     * 400 ms of playback buffer: reply audio comes over the network and through the JS thread in
     * bursts, and a short buffer runs dry between them (the voice breaks up). flush() still empties
     * it at once, so talking over the reply is not slower.
     */
    private const val PLAY_BUFFER_BYTES = SAMPLE_RATE * 2 * 4 / 10
    /** Start playing once 100 ms is buffered (Android 12+), not only when the whole buffer is full. */
    private const val START_THRESHOLD_FRAMES = SAMPLE_RATE / 10
  }

  /**
   * Phone-call audio (communication mode, voice-call output, echo-cancelled microphone) only where
   * echo cancelling really works. On emulators that path garbles the voice on the computer's
   * speakers and cancels nothing, so they get plain media playback and a plain microphone.
   */
  private val callMode = DeviceAudio.echoCancelling()

  private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val attributes = AudioAttributes.Builder()
    .setUsage(if (callMode) AudioAttributes.USAGE_VOICE_COMMUNICATION else AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()
  private var focusRequest: AudioFocusRequest? = null
  private var previousMode = AudioManager.MODE_NORMAL

  private var record: AudioRecord? = null
  private var track: AudioTrack? = null
  private val effects = mutableListOf<android.media.audiofx.AudioEffect>()
  private var micThread: Thread? = null
  private var playThread: Thread? = null

  private val queue = LinkedBlockingQueue<ByteArray>()
  private val trackLock = Object()
  /** Frames written to the track since the last flush (the head position restarts at 0 on flush). */
  private var framesWritten = 0L
  /** Audio was played since the last "playback ended" report. */
  private var playing = false
  /** Goes up on every flush(); audio taken from the queue before it is not written. */
  private var generation = 0

  @Volatile private var running = false
  @Volatile var muted = false

  @SuppressLint("MissingPermission")
  fun start() {
    if (running) return
    previousMode = audioManager.mode
    if (callMode) {
      // Communication mode turns on the platform's echo cancelling for this call.
      audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
    }
    requestFocus()
    if (callMode) routeOutput()

    val minRec = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val rec = AudioRecord(
      if (callMode) MediaRecorder.AudioSource.VOICE_COMMUNICATION else MediaRecorder.AudioSource.VOICE_RECOGNITION,
      SAMPLE_RATE,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
      maxOf(minRec, MIC_CHUNK_BYTES * 4),
    )
    if (rec.state != AudioRecord.STATE_INITIALIZED) {
      rec.release()
      restoreAudio()
      throw IllegalStateException("The microphone could not be opened")
    }
    if (callMode) attachEffects(rec.audioSessionId)

    val minPlay = AudioTrack.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val trk = AudioTrack.Builder()
      .setAudioAttributes(attributes)
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setSampleRate(SAMPLE_RATE)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build(),
      )
      .setBufferSizeInBytes(maxOf(minPlay, PLAY_BUFFER_BYTES))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .setSessionId(rec.audioSessionId)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      try {
        trk.setStartThresholdInFrames(minOf(START_THRESHOLD_FRAMES, trk.bufferSizeInFrames))
      } catch (e: Exception) {
        Log.w(TAG, "Start threshold not supported", e)
      }
    }

    record = rec
    track = trk
    running = true
    trk.play()
    rec.startRecording()
    micThread = Thread({ micLoop(rec) }, "DocVoiceMic").apply { priority = Thread.MAX_PRIORITY; start() }
    playThread = Thread({ playLoop(trk) }, "DocVoicePlay").apply { priority = Thread.MAX_PRIORITY; start() }
  }

  private fun attachEffects(session: Int) {
    try {
      if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(session)?.let { it.enabled = true; effects.add(it) }
      if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(session)?.let { it.enabled = true; effects.add(it) }
      if (AutomaticGainControl.isAvailable()) AutomaticGainControl.create(session)?.let { it.enabled = true; effects.add(it) }
    } catch (e: Exception) {
      Log.w(TAG, "Audio effects unavailable", e)
    }
  }

  private fun micLoop(rec: AudioRecord) {
    val buf = ByteArray(MIC_CHUNK_BYTES)
    while (running) {
      var got = 0
      while (got < buf.size && running) {
        val n = rec.read(buf, got, buf.size - got)
        if (n < 0) {
          Log.e(TAG, "Microphone read failed: $n")
          running = false
          onInterruption("microphone_failed")
          return
        }
        got += n
      }
      // Keep reading while muted so the echo canceller stays tuned; just send nothing.
      if (got == buf.size && !muted) onMic(buf.copyOf(), level(buf))
    }
  }

  private fun playLoop(trk: AudioTrack) {
    while (running) {
      val data = try {
        queue.poll(30, TimeUnit.MILLISECONDS)
      } catch (_: InterruptedException) {
        return
      }
      if (data == null) {
        reportEndIfDrained(trk)
        continue
      }
      val gen = synchronized(trackLock) { generation }
      var at = 0
      while (at < data.size && running) {
        val n = minOf(PLAY_CHUNK_BYTES, data.size - at)
        val keep = synchronized(trackLock) {
          // flush() since this audio was taken from the queue: it belongs to a cancelled reply.
          if (gen != generation) return@synchronized false
          val wrote = trk.write(data, at, n)
          if (wrote > 0) {
            framesWritten += wrote / 2
            playing = true
          }
          true
        }
        if (!keep) break
        at += n
      }
    }
  }

  private fun reportEndIfDrained(trk: AudioTrack) {
    val ended = synchronized(trackLock) {
      if (!playing) return
      // The head position counts frames actually played.
      val played = trk.playbackHeadPosition.toLong() and 0xffffffffL
      if (played + SAMPLE_RATE / 100 >= framesWritten) {
        playing = false
        Log.d(TAG, "playback ended: ${framesWritten * 1000 / SAMPLE_RATE} ms, underruns so far ${trk.underrunCount}")
        true
      } else false
    }
    if (ended) onPlaybackEnd()
  }

  /** Queue reply audio for playback. */
  fun play(data: ByteArray) {
    if (running && data.isNotEmpty()) queue.offer(data)
  }

  /** Drop everything queued or playing, right now. */
  fun flush() {
    val pending = ArrayList<ByteArray>()
    queue.drainTo(pending)
    synchronized(trackLock) {
      val trk = track ?: return
      generation++
      trk.pause()
      trk.flush()
      framesWritten = 0
      playing = false
      trk.play()
    }
  }

  fun stop() {
    if (!running) {
      restoreAudio()
      return
    }
    running = false
    queue.clear()
    micThread?.join(300)
    playThread?.interrupt()
    playThread?.join(300)
    try {
      record?.stop()
    } catch (_: Exception) {}
    record?.release()
    record = null
    synchronized(trackLock) {
      try {
        track?.pause()
        track?.flush()
        track?.stop()
      } catch (_: Exception) {}
      track?.release()
      track = null
    }
    effects.forEach { it.release() }
    effects.clear()
    restoreAudio()
  }

  private fun requestFocus() {
    val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attributes)
      .setOnAudioFocusChangeListener { change ->
        // A phone call or another app took the audio: the app should end or pause the call.
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) onInterruption("focus_lost")
      }
      .build()
    focusRequest = req
    audioManager.requestAudioFocus(req)
  }

  /** Headset or Bluetooth if one is connected, otherwise the loudspeaker (not the earpiece). */
  @Suppress("DEPRECATION")
  private fun routeOutput() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val devices = audioManager.availableCommunicationDevices
      val preferred = listOf(
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
        AudioDeviceInfo.TYPE_BLE_HEADSET,
        AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_USB_HEADSET,
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER,
      )
      val device = preferred.firstNotNullOfOrNull { t -> devices.firstOrNull { it.type == t } }
      if (device != null) audioManager.setCommunicationDevice(device)
    } else {
      val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
      val headset = outputs.any {
        it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET || it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
          it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
      }
      audioManager.isSpeakerphoneOn = !headset
    }
  }

  @Suppress("DEPRECATION")
  private fun restoreAudio() {
    focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
    focusRequest = null
    if (!callMode) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) audioManager.clearCommunicationDevice()
    else audioManager.isSpeakerphoneOn = false
    audioManager.mode = previousMode
  }

  /** Loudness 0..1 for the level meter (-60 dB .. 0 dB). */
  private fun level(buf: ByteArray): Float {
    var sum = 0.0
    val n = buf.size / 2
    for (i in 0 until n) {
      val s = ((buf[2 * i].toInt() and 0xff) or (buf[2 * i + 1].toInt() shl 8)).toShort() / 32768.0
      sum += s * s
    }
    val rms = sqrt(sum / n)
    val db = 20 * log10(maxOf(rms, 1e-6))
    return ((db + 60) / 60).coerceIn(0.0, 1.0).toFloat()
  }
}
