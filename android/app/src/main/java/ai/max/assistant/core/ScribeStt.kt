package ai.max.assistant.core

import android.util.Base64
import kotlinx.coroutines.*
import okhttp3.*
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.flow.*

/** User-owned key is decrypted only for the TLS handshake. No wake-ready cloud audio. */
class ScribeStt(private val vault: SecureVault, private val client: WebSocket.Factory = OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).pingInterval(15, TimeUnit.SECONDS).build()) {
    private val status = MutableStateFlow("NOT_TESTED")
    val health = status.asStateFlow()
    suspend fun testConnection(): String {
        val started = System.nanoTime()
        open {}.use { }
        return "AUTHENTICATION: PASS\nWEBSOCKET: PASS\nSESSION: PASS\nPCM 16 kHz configuration: PASS\n${(System.nanoTime() - started) / 1000000} ms\nMicrophone/transcription: NOT TESTED"
    }
    suspend fun open(onPartial: (String) -> Unit): Session = withContext(Dispatchers.IO) {
        val key = vault.get("elevenlabs") ?: run { status.value = "NOT_CONFIGURED"; throw ProviderFailure("Configure ElevenLabs before using Scribe realtime.", ProviderError.NO_API_KEY) }
        status.value = "CONNECTING"
        val session = Session(onPartial) { status.value = it }
        session.socket = client.newWebSocket(Request.Builder()
            .url("wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v2_realtime&audio_format=pcm_16000&commit_strategy=manual")
            .header("xi-api-key", key).build(), session)
        try { providerDeadline(12000) { session.ready.await() }; session }
        catch (e: Exception) { session.close(); throw e }
    }
    class Session(private val onPartial: (String) -> Unit, private val state: (String) -> Unit = {}) : WebSocketListener(), AutoCloseable {
        internal lateinit var socket: WebSocket
        internal val ready = CompletableDeferred<Unit>()
        private val result = CompletableDeferred<String>()
        private val failure = AtomicReference<ProviderFailure?>(null)
        private val closed = AtomicBoolean(false)
        private val buffer = ByteArrayOutputStream(3200)
        override fun onMessage(webSocket: WebSocket, text: String) {
            if (closed.get()) return
            try {
                if (text.length > 100000) throw ProviderFailure("Speech result exceeded safety limit.")
                val event = JSONObject(text)
                when (event.optString("message_type")) {
                    "session_started" -> {
                        val config = event.getJSONObject("config")
                        if (config.optInt("sample_rate") != 16000 || config.optString("audio_format") != "pcm_16000") throw ProviderFailure("Scribe audio configuration mismatch.", ProviderError.INVALID_RESPONSE)
                        state("READY"); ready.complete(Unit)
                    }
                    "partial_transcript" -> onPartial(event.optString("text").take(12000))
                    "committed_transcript" -> result.complete(event.optString("text").trim().take(12000))
                    else -> if (event.has("error")) {
                        val type = event.optString("message_type")
                        val code = when { "auth" in type -> ProviderError.INVALID_API_KEY; "quota" in type -> ProviderError.QUOTA; "rate" in type || "throttl" in type -> ProviderError.RATE_LIMITED; "input" in type || "invalid" in type -> ProviderError.BAD_REQUEST; else -> ProviderError.PROVIDER_UNAVAILABLE }
                        fail("Scribe: ${code.name}", code)
                    }
                }
            } catch (_: Exception) { fail("Invalid speech provider response.") }
        }
        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            if (closed.get()) return
            val error = response?.let(::providerHttpFailure) ?: normalizedProviderFailure(t)
            fail("Scribe: ${error.code.name}. Text chat remains available.", error.code)
        }
        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { if (!result.isCompleted) fail("Scribe connection ended before a final transcript.") }
        private fun fail(message: String, code: ProviderError = ProviderError.INVALID_RESPONSE) { if (closed.get()) return; val error = ProviderFailure(message, code); failure.set(error); state(if (code == ProviderError.INVALID_API_KEY) "AUTH_ERROR" else code.name); ready.completeExceptionally(error); result.completeExceptionally(error) }
        fun send(frame: ShortArray, length: Int) {
            check(!closed.get())
            require(length in 0..frame.size)
            failure.get()?.let { throw it }
            state("STREAMING")
            for (i in 0 until length) { buffer.write(frame[i].toInt() and 255); buffer.write((frame[i].toInt() shr 8) and 255) }
            if (buffer.size() >= 3200) flush(false)
        }
        private fun flush(commit: Boolean) {
            // Bound unsent network audio to two seconds. Fail instead of unbounded buffering.
            if (socket.queueSize() > 128000) throw ProviderFailure("Speech network is too slow. Please retry.")
            val data = buffer.toByteArray(); buffer.reset()
            val event = JSONObject().put("message_type", "input_audio_chunk").put("audio_base_64", Base64.encodeToString(data, Base64.NO_WRAP)).put("commit", commit).put("sample_rate", 16000)
            if (!socket.send(event.toString())) throw ProviderFailure("Speech connection is closed.")
        }
        suspend fun finish(): String {
            flush(true)
            return providerDeadline(15000) { result.await() }
        }
        override fun close() { closed.set(true); if (::socket.isInitialized) socket.cancel(); buffer.reset(); if (failure.get() == null) state("NOT_CONNECTED") }
    }
}
