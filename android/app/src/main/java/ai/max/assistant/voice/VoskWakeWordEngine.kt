package ai.max.assistant.voice

import ai.max.assistant.core.*
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.vosk.*
import org.vosk.android.StorageService

/** Software keyword spotting: exact final phrase + confidence + unknown grammar; no network. */
class VoskWakeWordEngine(private val context: Context) : WakeWordEngine {
    private val events = MutableSharedFlow<WakeEvent>(extraBufferCapacity = 1)
    override val wakeEvents = events.asSharedFlow()
    private val status = MutableStateFlow("Not loaded")
    override val health = status.asStateFlow()
    private var model: Model? = null
    private var recognizer: Recognizer? = null
    override suspend fun start() = withContext(Dispatchers.IO) {
        if (recognizer != null) return@withContext
        status.value = "Loading local wake model"
        LibVosk.setLogLevel(LogLevel.WARNINGS)
        val path = StorageService.sync(context, "vosk-model-small-en-us-0.15", "wake-model-v2")
        val loaded = Model(path)
        try {
            recognizer = Recognizer(loaded, 16000f, "[\"hey max\", \"[unk]\"]").apply { setWords(true) }
            model = loaded
            status.value = "Local wake model loaded"
        } catch (e: Exception) { loaded.close(); status.value = "Wake model unavailable"; throw e }
    }
    override fun processAudio(pcm: ShortArray, length: Int) {
        val rec = recognizer ?: return
        if (!rec.acceptWaveForm(pcm, length)) return
        val result = JSONObject(rec.result)
        val words = result.optJSONArray("result") ?: return
        if (words.length() != 2) return
        val confidence = (0 until words.length()).minOf { words.getJSONObject(it).optDouble("conf", 0.0) }
        val phrase = result.optString("text")
        if (validWake(phrase, confidence, false)) events.tryEmit(WakeEvent(phrase, confidence))
    }
    override fun stop() { recognizer?.close(); recognizer = null; model?.close(); model = null; status.value = "Stopped" }
    override fun close() = stop()
}
