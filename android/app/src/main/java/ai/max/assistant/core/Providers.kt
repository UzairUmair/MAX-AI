package ai.max.assistant.core

import ai.max.assistant.data.Preferences
import android.util.Base64
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.first
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class ProviderClient(private val client: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).callTimeout(90, TimeUnit.SECONDS).build()) {
    private suspend fun awaitResponse(call: Call): Response = suspendCancellableCoroutine { continuation ->
        continuation.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (continuation.isActive) continuation.resumeWithException(normalizedProviderFailure(e)) }
            override fun onResponse(call: Call, response: Response) {
                if (!continuation.isActive) response.close()
                else continuation.resume(response) { _, value, _ -> value.close() }
            }
        })
    }
    suspend fun <T> read(request: Request, block: (Response) -> T): T = withContext(Dispatchers.IO) {
        val call = client.newCall(request)
        // Keep cancellation attached through body consumption, not only until headers arrive.
        val cancellation = launch(start = CoroutineStart.UNDISPATCHED) {
            try { awaitCancellation() } finally { call.cancel() }
        }
        try { awaitResponse(call).use(block) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { ensureActive(); throw normalizedProviderFailure(e) }
        finally { cancellation.cancel() }
    }
    suspend fun getJson(request: Request): String = providerDeadline(20000) { read(request) { response ->
        if (!response.isSuccessful) throw providerHttpFailure(response)
        val body = response.body ?: throw ProviderFailure("Empty response.", ProviderError.INVALID_RESPONSE)
        val source = body.source()
        source.request(2_000_001)
        if (source.buffer.size > 2_000_000) throw ProviderFailure("Response exceeds the catalog safety limit.", ProviderError.INVALID_RESPONSE)
        source.readUtf8()
    } }
    suspend fun json(url: String, key: String, body: JSONObject, header: String = "x-goog-api-key"): JSONObject = withContext(Dispatchers.IO) {
        read(Request.Builder().url(url).header(header, key).post(body.toString().toRequestBody("application/json".toMediaType())).build()) {
            if (!it.isSuccessful) throw providerHttpFailure(it)
            JSONObject(it.body?.string() ?: throw ProviderFailure("Provider returned no content."))
        }
    }
}
class GeminiModel(private val client: ProviderClient, private val vault: SecureVault, private val preferences: Preferences) : ModelProvider {
    override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String = respondWithModel(preferences.settings.first().model, messages, system, onDelta)
    suspend fun respondWithModel(model: String, messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String = withContext(Dispatchers.IO) {
        val key = vault.get("gemini") ?: throw ProviderFailure("No AI provider configured. Add a Gemini key in Settings → AI & Models.")
        require(Regex("[a-zA-Z0-9._-]+").matches(model)) { "Invalid model identifier" }
        val contents = JSONArray()
        messages.forEach { contents.put(JSONObject().put("role", if (it.role == "assistant") "model" else "user").put("parts", JSONArray().put(JSONObject().put("text", it.text)))) }
        val body = JSONObject().put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", system)))).put("contents", contents)
        val request = Request.Builder().url("https://generativelanguage.googleapis.com/v1beta/models/$model:streamGenerateContent?alt=sse").header("x-goog-api-key", key).post(body.toString().toRequestBody("application/json".toMediaType())).build()
        client.read(request) { response ->
            if (!response.isSuccessful) throw providerHttpFailure(response)
            val source = response.body?.source() ?: throw ProviderFailure("Empty provider response")
            val output = StringBuilder()
            var completed = false
            while (!source.exhausted()) {
                ensureActive()
                val line = source.readUtf8LineStrict(1048576)
                if (!line.startsWith("data:")) continue
                val data = JSONObject(line.substringAfter(':').trim())
                if (data.has("error")) throw ProviderFailure("Gemini stream failed.", ProviderError.INVALID_RESPONSE)
                val candidate = data.optJSONArray("candidates")?.optJSONObject(0)
                val reason = candidate?.optString("finishReason").orEmpty()
                if (reason.isNotBlank()) {
                    if (reason != "STOP") throw ProviderFailure("Gemini did not complete the answer ($reason).", ProviderError.INVALID_RESPONSE)
                    completed = true
                }
                val parts = candidate?.optJSONObject("content")?.optJSONArray("parts") ?: continue
                for (index in 0 until parts.length()) {
                    val part = parts.getJSONObject(index)
                    if (!part.optBoolean("thought")) { output.append(part.optString("text")); if (output.length > 120000) throw ProviderFailure("Response exceeded safe length.", ProviderError.INVALID_RESPONSE); onDelta(output.toString()) }
                }
            }
            if (!completed || output.isBlank()) throw ProviderFailure("Gemini response interrupted or empty.", ProviderError.INVALID_RESPONSE)
            output.toString()
        }
    }
}
class GeminiStt(private val client: ProviderClient, private val vault: SecureVault, private val prefs: Preferences) : SttProvider {
    override suspend fun transcribe(pcm: ByteArray): String = withContext(Dispatchers.IO) {
        val key = vault.get("gemini") ?: throw ProviderFailure("Configure Gemini to transcribe active speech.")
        val parts = JSONArray().put(JSONObject().put("text", "Transcribe this audio accurately. Preserve Urdu, Roman Urdu and English naturally. Return only the transcript. If there is no intelligible speech return an empty string."))
            .put(JSONObject().put("inlineData", JSONObject().put("mimeType", "audio/wav").put("data", Base64.encodeToString(wave(pcm), Base64.NO_WRAP))))
        val model = prefs.geminiInputModel().removePrefix("models/")
        if (!Regex("[a-zA-Z0-9._-]+").matches(model)) throw ProviderFailure("Choose a valid Gemini model for speech input in AI & Models.", ProviderError.MODEL_NOT_SUPPORTED)
        val result = try {
            client.json("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent", key, JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", parts))))
        } catch (e: ProviderFailure) {
            if (e.code == ProviderError.MODEL_NOT_FOUND) throw ProviderFailure("Speech input model $model is unavailable (HTTP 404). Refresh Gemini models in AI & Models and choose an available audio-input model.", e.code, e.httpStatus)
            throw e
        }
        result.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optString("text")?.trim() ?: ""
    }
    private fun wave(pcm: ByteArray) = ByteBuffer.allocate(44 + pcm.size).order(ByteOrder.LITTLE_ENDIAN).apply {
        put("RIFF".toByteArray()); putInt(36 + pcm.size); put("WAVEfmt ".toByteArray()); putInt(16); putShort(1); putShort(1); putInt(16000); putInt(32000); putShort(2); putShort(16); put("data".toByteArray()); putInt(pcm.size); put(pcm)
    }.array()
}
/** Both providers return 24 kHz mono signed little-endian PCM; playback has one owner. */
class TtsManager(private val client: ProviderClient, private val vault: SecureVault, private val prefs: Preferences) : SpeechProvider {
    @Volatile private var simulateFailure = false
    private val failover = SpeechFailover({ text -> if (ai.max.assistant.BuildConfig.DEBUG && simulateFailure) throw ProviderFailure("Simulated Google failure.", ProviderError.PROVIDER_UNAVAILABLE); providerDeadline(30000) { primary(text) } }, { text -> fallback(text) }, {
        val settings = prefs.settings.first()
        withContext(Dispatchers.IO) { settings.ttsFallback && vault.configured("elevenlabs") && settings.elevenVoice.isNotBlank() }
    })
    val health = failover.health
    suspend fun simulateGoogleFailure(value: Boolean) { require(ai.max.assistant.BuildConfig.DEBUG); simulateFailure = value; if (!value) failover.reset() }
    suspend fun synthesizeResult(text: String): SpeechResult = withContext(Dispatchers.IO) { failover.synthesize(text) }
    override suspend fun synthesize(text: String): ByteArray = synthesizeResult(text).pcm
    suspend fun testVoice(provider: String): ByteArray = withContext(Dispatchers.IO) {
        validPcm(providerDeadline(30000) { if (provider == "google") primary("Hello. This is a MAX voice test.") else fallback("Hello. This is a MAX voice test.") })
    }
    private suspend fun fallback(text: String): ByteArray = providerDeadline(30000) {
            val settings = prefs.settings.first()
            val key = vault.get("elevenlabs")
            if (key.isNullOrBlank() || settings.elevenVoice.isBlank()) throw ProviderFailure("Speech output unavailable. Your answer remains on screen.", ProviderError.NO_API_KEY)
            require(Regex("[a-zA-Z0-9_-]+").matches(settings.elevenVoice))
            val body = JSONObject().put("text", text.take(5000)).put("model_id", settings.elevenModel)
            val request = Request.Builder().url("https://api.elevenlabs.io/v1/text-to-speech/${settings.elevenVoice}/stream?output_format=pcm_24000").header("xi-api-key", key).post(body.toString().toRequestBody("application/json".toMediaType())).build()
            client.read(request) {
                if (!it.isSuccessful) throw providerHttpFailure(it)
                val source = it.body?.source() ?: throw ProviderFailure("No speech audio", ProviderError.INVALID_RESPONSE)
                source.request(8L * 1024 * 1024 + 1)
                if (source.buffer.size > 8 * 1024 * 1024) throw ProviderFailure("Speech exceeds audio safety limit.", ProviderError.INVALID_RESPONSE)
                validPcm(source.readByteArray())
            }
    }
    private suspend fun primary(text: String): ByteArray {
        val key = vault.get("gemini") ?: throw ProviderFailure("Gemini speech is not configured.", ProviderError.NO_API_KEY)
        val settings = prefs.settings.first()
        val config = JSONObject().put("responseModalities", JSONArray().put("AUDIO")).put("speechConfig", JSONObject().put("voiceConfig", JSONObject().put("prebuiltVoiceConfig", JSONObject().put("voiceName", settings.voice))))
        val body = JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", JSONArray().put(JSONObject().put("text", text.take(5000)))))).put("generationConfig", config)
        val result = client.json("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:generateContent", key, body)
        val data = result.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optJSONObject("inlineData")?.optString("data") ?: throw ProviderFailure("No speech audio")
        return validPcm(Base64.decode(data, Base64.DEFAULT))
    }
}
