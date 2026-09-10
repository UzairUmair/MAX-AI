package ai.max.assistant.ui

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.SystemClock
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

/** PC beep: 880→1760 Hz sine, 80 ms, exponential fade. One preloaded sound. */
class ClickSound(private val context: Context) : AutoCloseable {
    private val audio = context.getSystemService(AudioManager::class.java)
    private val pool = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build()
    @Volatile private var ready = false
    @Volatile private var closed = false
    private var sound = 0
    private var last = 0L
    fun prepare() {
        val samples = 3528
        val buffer = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put("RIFF".toByteArray()).putInt(36 + samples * 2).put("WAVEfmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(44100).putInt(88200).putShort(2).putShort(16).put("data".toByteArray()).putInt(samples * 2)
        var phase = 0.0
        repeat(samples) { i ->
            val fraction = i.toDouble() / samples
            phase += 2 * PI * 880 * 2.0.pow(fraction) / 44100
            val gain = .12 * (1.0 / 120).pow(fraction) * min(1.0, i / 88.0)
            buffer.putShort((sin(phase) * gain * Short.MAX_VALUE).toInt().toShort())
        }
        val file = File(context.cacheDir, "max-click-v1.wav")
        file.writeBytes(buffer.array())
        synchronized(this) {
            if (closed) return
            pool.setOnLoadCompleteListener { _, _, status -> ready = status == 0 && !closed }
            sound = pool.load(file.absolutePath, 1)
        }
    }
    fun click() {
        if (closed || !ready || audio.ringerMode != AudioManager.RINGER_MODE_NORMAL || SystemClock.elapsedRealtime() - last < 80) return
        last = SystemClock.elapsedRealtime()
        pool.play(sound, .6f, .6f, 0, 0, 1f)
    }
    override fun close() = synchronized(this) { closed = true; ready = false; pool.release() }
}
