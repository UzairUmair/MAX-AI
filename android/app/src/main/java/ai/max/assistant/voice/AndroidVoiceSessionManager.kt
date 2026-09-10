package ai.max.assistant.voice

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.*
import android.os.SystemClock
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

class AndroidVoiceSessionManager(
    private val context: Context, private val prefs: Preferences, private val wake: WakeWordEngine,
    private val stt: SttProvider, private val tts: SpeechProvider, private val commands: CommandOrchestrator, private val dao: MaxDao, private val scribe: ScribeStt? = null
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val lock = Mutex()
    private var session: Job? = null
    private val mutableState = MutableStateFlow(VoiceState())
    val state = mutableState.asStateFlow()
    private val audioLevels = MutableStateFlow(0f to 0f)
    val levels = audioLevels.asStateFlow()
    private val wakeUi = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val activations = wakeUi.asSharedFlow()
    private val audio = context.getSystemService(AudioManager::class.java)
    private var focus: AudioFocusRequest? = null
    private val deadline = IdleDeadline()
    private val detected = AtomicReference<WakeEvent?>(null)
    private val endpoint = AtomicBoolean(false)
    private var recognitionOwned = false
    /** Diagnostic work reserves the same session owner; it never competes with voice playback. */
    suspend fun runDiagnostic(action: suspend () -> Unit) {
        val task = lock.withLock {
            require(session?.isActive != true) { "End the active voice session before testing speech." }
            scope.async {
                try { phase(VoicePhase.RECOVERING, "Testing speech provider"); action() }
                finally { releaseFocus(); mutableState.value = VoiceState(detail = "Speech test ended") }
            }.also { session = it }
        }
        try { task.await() } finally { withContext(NonCancellable) { if (!task.isCompleted) task.cancelAndJoin() } }
    }
    suspend fun testSpeech(synthesize: suspend () -> ByteArray) = runDiagnostic {
        val pcm = synthesize()
        acquireFocus()
        play(pcm, prefs.settings.first().speechSpeed)
    }

    /** Android's system RecognitionService adapter shares this same microphone owner. */
    fun recognizeOnce(onReady: () -> Unit, onResult: (String) -> Unit, onError: (Int) -> Unit) = scope.launch {
        lock.withLock {
            if (session?.isActive == true) { onError(android.speech.SpeechRecognizer.ERROR_RECOGNIZER_BUSY); return@withLock }
            recognitionOwned = true
            endpoint.set(false)
            deadline.clear()
            session = scope.launch {
                try {
                    acquireFocus()
                    val text = captureTranscript(18, onReady)
                    releaseFocus()
                    if (text.isNullOrBlank()) onError(android.speech.SpeechRecognizer.ERROR_NO_MATCH) else onResult(text)
                } catch (e: CancellationException) { throw e }
                catch (e: SecurityException) { onError(android.speech.SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) }
                catch (e: Exception) { onError(android.speech.SpeechRecognizer.ERROR_CLIENT) }
                finally { recognitionOwned = false; releaseFocus(); deadline.clear(); mutableState.value = VoiceState(detail = "Recognition ended") }
            }
        }
    }
    fun finishRecognition() { if (recognitionOwned) endpoint.set(true) }
    fun cancelRecognition() { if (recognitionOwned) stop() }

    fun start(alwaysReady: Boolean, explicit: Boolean) = scope.launch {
        lock.withLock {
            session?.cancelAndJoin()
            endpoint.set(false)
            deadline.clear()
            session = scope.launch { runSession(alwaysReady, explicit) }
        }
    }
    fun stop(detail: String = "Microphone stopped", preserveError: Boolean = false) = scope.launch {
        lock.withLock {
            val previous = state.value
            session?.cancelAndJoin(); session = null; deadline.clear()
            mutableState.value = if (preserveError && previous.phase == VoicePhase.ERROR) previous.copy(alwaysReady = false) else VoiceState(detail = detail)
        }
    }
    private fun phase(value: VoicePhase, detail: String) {
        if (value !in setOf(VoicePhase.LISTENING, VoicePhase.USER_SPEAKING, VoicePhase.SPEAKING)) audioLevels.value = 0f to 0f
        mutableState.update { it.copy(phase = value, detail = detail) }
    }
    private suspend fun runSession(alwaysReady: Boolean, explicit: Boolean) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            mutableState.value = VoiceState(phase = VoicePhase.ERROR, detail = "Microphone permission is required. Enable it from MAX.")
            return
        }
        mutableState.value = VoiceState(phase = VoicePhase.RECOVERING, alwaysReady = alwaysReady, detail = "Preparing microphone")
        val history = mutableListOf<ModelMessage>()
        var active = explicit
        var eventJob: Job? = null
        var conversation: Conversation? = null
        try {
            if (alwaysReady) {
                wake.start()
                detected.set(null)
                eventJob = scope.launch { wake.wakeEvents.collect { event ->
                    if (state.value.phase == VoicePhase.WAKE_READY && validWake(event.phrase, event.confidence, audio.isMusicActive)) detected.set(event)
                } }
            }
            while (currentCoroutineContext().isActive) {
                if (!active) {
                    if (!alwaysReady) break
                    waitForWake()
                    active = true
                    phase(VoicePhase.WAKING, "Hey MAX detected")
                    wakeUi.tryEmit(Unit)
                }
                acquireFocus()
                val settings = prefs.settings.first()
                val transcript = captureTranscript(settings.timeout)
                releaseFocus()
                if (transcript == null) {
                    deadline.clear()
                    // A quiet listening window is not an ended continuous session.
                    active = settings.continuous
                    if (active) { phase(VoicePhase.LISTENING, "No speech detected yet. Still listening; tap the orb to stop."); delay(250) }
                    continue
                }
                if (transcript.isBlank()) {
                    if (deadline.expired(SystemClock.elapsedRealtime())) active = false
                    continue
                }
                deadline.realTurn()
                if (conversation == null) { conversation = Conversation(title = transcript.take(70)); dao.save(conversation) }
                val currentConversation = conversation
                dao.save(Message(conversationId = currentConversation.id, role = "user", content = transcript))
                mutableState.update { it.copy(transcript = transcript, response = "") }
                phase(VoicePhase.THINKING, "Thinking")
                if (IntentEngine.parse(transcript).intent != CommandIntent.CHAT) phase(VoicePhase.EXECUTING, "Processing your command")
                val response = commands.reply(transcript, history.takeLast(24))
                dao.save(Message(conversationId = currentConversation.id, role = "assistant", content = response))
                dao.save(currentConversation.copy(updatedAt = System.currentTimeMillis()))
                dao.record(ActivityEvent(title = "Voice command processed", detail = "Saved in Chats", category = "MAX Actions"))
                mutableState.update { it.copy(response = response) }
                history += ModelMessage("user", transcript); history += ModelMessage("assistant", response)
                if (history.size > 24) history.subList(0, history.size - 24).clear()
                phase(VoicePhase.THINKING, "Preparing speech")
                try {
                    val output = tts.synthesize(response)
                    acquireFocus()
                    play(output, settings.speechSpeed)
                } catch (e: CancellationException) { throw e } catch (e: Exception) {
                    phase(VoicePhase.RECOVERING, "Speech unavailable; answer saved in Chats")
                    dao.record(ActivityEvent(title = "Speech output unavailable", attention = true))
                } finally { releaseFocus() }
                active = settings.continuous
            }
            mutableState.value = state.value.copy(phase = VoicePhase.DORMANT, alwaysReady = false, detail = "Session ended")
        } catch (e: CancellationException) { throw e } catch (e: Exception) {
            val reason = when (e) {
                is ProviderFailure -> when (state.value.phase) {
                    VoicePhase.TRANSCRIBING -> "Speech input: ${e.message.orEmpty()}"
                    VoicePhase.THINKING -> "AI reply: ${e.message.orEmpty()}"
                    else -> e.message.orEmpty()
                }
                is SecurityException -> "Microphone access was blocked. Enable microphone access in Android Settings and keep MAX open when starting."
                is IllegalStateException -> when (e.message) {
                    "Audio focus unavailable" -> "Audio is in use by another app. Close the call or recorder, then tap the orb."
                    "Microphone unavailable", "Microphone interrupted", "Unsupported microphone format", "Microphone PCM format mismatch" -> "Microphone unavailable. Close other recording apps and check Android's microphone privacy switch."
                    else -> "Voice setup failed. Restart MAX and retry."
                }
                else -> "Voice failed (${e.javaClass.simpleName}). Check the selected speech provider in Settings."
            }
            mutableState.update { it.copy(phase = VoicePhase.ERROR, alwaysReady = false, detail = reason) }
        } finally {
            eventJob?.cancelAndJoin()
            withContext(NonCancellable + Dispatchers.IO) { wake.stop() }
            releaseFocus()
        }
    }
    @Suppress("MissingPermission")
    private fun recorder(): AudioRecord {
        val size = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        check(size > 0) { "Unsupported microphone format" }
        val record = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(size * 2, 6400))
        if (record.state != AudioRecord.STATE_INITIALIZED) { record.release(); error("Microphone unavailable") }
        if (record.sampleRate != 16000 || record.channelCount != 1 || record.audioFormat != AudioFormat.ENCODING_PCM_16BIT) { record.release(); error("Microphone PCM format mismatch") }
        try { record.startRecording(); check(record.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone unavailable" } }
        catch (e: Exception) { record.release(); throw e }
        return record
    }
    private suspend fun waitForWake() = withContext(Dispatchers.IO) {
        val record = recorder()
        try {
            phase(VoicePhase.WAKE_READY, "Ready for Hey MAX • local detection")
            val frame = ShortArray(1600)
            while (isActive) {
                val count = record.read(frame, 0, frame.size)
                check(count > 0) { "Microphone interrupted" }
                if (!audio.isMusicActive) wake.processAudio(frame, count)
                if (detected.getAndSet(null) != null && !audio.isMusicActive) break
            }
        } finally { runCatching { record.stop() }; record.release() }
    }
    /** Fixed 30-second cap; dormant frames never enter this buffer or the network. */
    private suspend fun capture(timeout: Int, onReady: () -> Unit = {}, stream: ScribeStt.Session? = null): ByteArray? = withContext(Dispatchers.IO) {
        val record = recorder()
        try {
            phase(VoicePhase.LISTENING, "Speak naturally, MAX is listening")
            withContext(Dispatchers.Main.immediate) { onReady() }
            deadline.listening(SystemClock.elapsedRealtime(), timeout)
            val frame = ShortArray(320)
            val output = ByteArrayOutputStream(if (stream == null) 960000 else 32)
            var voicedFrames = 0
            var silentFrames = 0
            var started = false
            var levelFrames = 0
            var smoothed = 0f
            var capturedBytes = 0
            while (isActive && capturedBytes < 960000) {
                val count = record.read(frame, 0, frame.size)
                check(count > 0) { "Microphone interrupted" }
                capturedBytes += count * 2
                stream?.send(frame, count)
                val rms = sqrt((0 until count).sumOf { frame[it].toDouble() * frame[it] } / count)
                smoothed = smoothed * .75f + (rms / 6000.0).toFloat().coerceIn(0f, 1f) * .25f
                if (++levelFrames % 5 == 0) audioLevels.value = smoothed to 0f
                if (rms > 600) { voicedFrames++; silentFrames = 0 } else silentFrames++
                if (voicedFrames >= 5) { started = true; phase(VoicePhase.USER_SPEAKING, "Hearing speech") }
                // Include onset frames so the beginning of short commands isn't clipped.
                if (stream == null) for (index in 0 until count) { output.write(frame[index].toInt() and 255); output.write((frame[index].toInt() shr 8) and 255) }
                if (started && silentFrames >= 35) return@withContext output.toByteArray()
                if (endpoint.getAndSet(false)) return@withContext if (started) output.toByteArray() else null
                if (deadline.expired(SystemClock.elapsedRealtime())) return@withContext if (started) output.toByteArray() else null
            }
            if (started) output.toByteArray() else null
        } finally { audioLevels.value = 0f to 0f; runCatching { record.stop() }; record.release() }
    }
    private suspend fun captureTranscript(timeout: Int, onReady: () -> Unit = {}): String? {
        val streaming = prefs.settings.first().sttProvider == "scribe"
        phase(VoicePhase.RECOVERING, if (streaming) "Connecting active speech" else "Preparing microphone")
        val session = if (streaming) (scribe ?: throw ProviderFailure("Scribe is unavailable.")).open { partial ->
            // Interim text is display-only; it never reaches command execution.
            mutableState.update { it.copy(transcript = partial) }
        } else null
        return try {
            val pcm = capture(timeout, onReady, session) ?: return null
            phase(VoicePhase.TRANSCRIBING, "Finalizing your speech")
            if (session != null) session.finish() else stt.transcribe(pcm)
        } finally { session?.close() }
    }
    private fun acquireFocus() {
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setOnAudioFocusChangeListener { change -> if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) stop("Audio focus moved to another app. Tap mic to resume.") }.build()
        check(audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { "Audio focus unavailable" }
        focus = request
    }
    private fun releaseFocus() { focus?.let(audio::abandonAudioFocusRequest); focus = null }
    private suspend fun play(pcm: ByteArray, speed: Float) = withContext(Dispatchers.IO) {
        val track = AudioTrack.Builder().setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(24000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(24000).setTransferMode(AudioTrack.MODE_STREAM).build()
        try {
            check(track.state == AudioTrack.STATE_INITIALIZED)
            track.playbackParams = PlaybackParams().setSpeed(speed)
            track.play()
            phase(VoicePhase.SPEAKING, "Speaking")
            // Read the playback cursor, not the write cursor, so queued audio is not shown early.
            val meter = launch {
                while (isActive) {
                    val start = (track.playbackHeadPosition.toLong() * 2).coerceIn(0, pcm.size.toLong()).toInt()
                    val end = minOf(start + 2400, pcm.size - 1)
                    var sum = 0.0; var samples = 0
                    var i = start
                    while (i < end) { val sample = ((pcm[i].toInt() and 255) or (pcm[i + 1].toInt() shl 8)).toShort().toDouble(); sum += sample * sample; samples++; i += 2 }
                    audioLevels.value = 0f to if (samples == 0) 0f else (sqrt(sum / samples) / 9000).toFloat().coerceIn(0f, 1f)
                    delay(80)
                }
            }
            try {
            var offset = 0
            while (offset < pcm.size && isActive) { val n = track.write(pcm, offset, minOf(4800, pcm.size - offset)); check(n > 0); offset += n }
            withTimeout((pcm.size / 48L + 5000).coerceAtMost(180000)) { while (track.playbackHeadPosition < pcm.size / 2 && isActive) delay(40) }
            } finally { meter.cancelAndJoin() }
        } finally { audioLevels.value = 0f to 0f; runCatching { track.stop() }; track.release() }
    }
}
