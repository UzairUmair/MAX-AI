package ai.max.assistant.core

import kotlinx.coroutines.*
import okhttp3.Request
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.*

data class ModelCapabilities(val streaming: Boolean? = null, val tools: Boolean? = null, val imageInput: Boolean? = null, val structuredOutput: Boolean? = null, val reasoning: Boolean? = null)
data class ModelDescriptor(val id: String, val name: String, val baseId: String = id, val inputTokens: Long? = null, val outputTokens: Long? = null, val actions: List<String> = emptyList(), val capabilities: ModelCapabilities = ModelCapabilities(), val description: String = "")
data class VoiceDescriptor(val id: String, val name: String, val category: String)
data class VoicePage(val voices: List<VoiceDescriptor>, val next: String?)
private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }
private fun JSONObject.limit(name: String): Long? = if (has(name) && !isNull(name)) getLong(name) else null

/** Catalogs are fetched only on explicit user action. Unknown capabilities remain unknown. */
class ProviderCatalog(private val client: ProviderClient, private val vault: SecureVault) {
    private suspend fun get(provider: String, url: String): String = withContext(Dispatchers.IO) {
        val key = vault.get(provider)?.takeIf(String::isNotBlank) ?: throw ProviderFailure("Save a $provider API key first.", ProviderError.NO_API_KEY)
        val request = Request.Builder().url(url)
        when (provider) { "gemini" -> request.header("x-goog-api-key", key); "elevenlabs" -> request.header("xi-api-key", key); else -> request.header("Authorization", "Bearer $key") }
        client.getJson(request.build())
    }
    suspend fun models(provider: String): List<ModelDescriptor> = when (provider) {
        "gemini" -> {
            val all = mutableListOf<ModelDescriptor>(); val seen = mutableSetOf<String>(); var token = ""
            do {
                val url = "https://generativelanguage.googleapis.com/v1beta/models".toHttpUrl().newBuilder().addQueryParameter("pageSize", "1000")
                if (token.isNotBlank()) url.addQueryParameter("pageToken", token)
                val page = JSONObject(get(provider, url.build().toString()))
                all += parseGemini(page)
                token = page.optString("nextPageToken").takeUnless { it == "null" }.orEmpty()
                if (token.isNotBlank() && (!seen.add(token) || seen.size > 20)) throw ProviderFailure("Model pagination exceeded safety limits.", ProviderError.INVALID_RESPONSE)
            } while (token.isNotBlank())
            all.distinctBy { it.id }
        }
        "groq" -> parseGroq(JSONObject(get(provider, "https://api.groq.com/openai/v1/models")))
        "elevenlabs" -> JSONArray(get(provider, "https://api.elevenlabs.io/v1/models")).objects().filter { it.optBoolean("can_do_text_to_speech") }.map { ModelDescriptor(it.getString("model_id"), it.optString("name", it.getString("model_id")), actions = listOf("textToSpeech"), description = it.optString("description")) }
        else -> throw ProviderFailure("Dynamic discovery is currently available for Gemini, Groq and ElevenLabs. Other adapters retain manual model selection.", ProviderError.MODEL_NOT_SUPPORTED)
    }
    suspend fun voices(search: String = "", next: String? = null): VoicePage {
        val url = "https://api.elevenlabs.io/v2/voices".toHttpUrl().newBuilder().addQueryParameter("page_size", "100").addQueryParameter("search", search.take(160))
        next?.let { url.addQueryParameter("next_page_token", it) }
        val page = JSONObject(get("elevenlabs", url.build().toString()))
        val more = page.optBoolean("has_more")
        val token = page.optString("next_page_token").takeIf { it.isNotBlank() && it != "null" }
        if (more && token == null) throw ProviderFailure("Voice pagination token is missing.", ProviderError.INVALID_RESPONSE)
        return VoicePage(page.getJSONArray("voices").objects().map { VoiceDescriptor(it.getString("voice_id"), it.optString("name"), it.optString("category")) }, if (more) token else null)
    }
    companion object {
        fun parseGemini(page: JSONObject): List<ModelDescriptor> = page.getJSONArray("models").objects().mapNotNull { model ->
            val methods = model.optJSONArray("supportedGenerationMethods") ?: JSONArray()
            val actions = (0 until methods.length()).map { methods.getString(it) }
            val id = model.getString("name").removePrefix("models/")
            // Listing only proves method support, not vision/tools support. Exclude specialized output models.
            if ("generateContent" !in actions || Regex("tts|robotics|embedding|imagen|image-generation|image-preview|image-only", RegexOption.IGNORE_CASE).containsMatchIn(id)) null
            else ModelDescriptor(id, model.optString("displayName", id), model.optString("baseModelId", id), model.limit("inputTokenLimit"), model.limit("outputTokenLimit"), actions,
                ModelCapabilities(reasoning = if (model.has("thinking")) model.getBoolean("thinking") else null), model.optString("description"))
        }
        fun parseGroq(page: JSONObject): List<ModelDescriptor> = page.getJSONArray("data").objects().mapNotNull { model ->
            val id = model.getString("id")
            val irrelevant = Regex("whisper|orpheus|tts|embed|guard|safety|safeguard", RegexOption.IGNORE_CASE).containsMatchIn(id)
            if (irrelevant || (model.has("active") && !model.optBoolean("active"))) null
            else ModelDescriptor(id, id, inputTokens = model.limit("context_window"), description = "Live catalog candidate; advanced capabilities unknown. Test inference and streaming before use.")
        }
    }
}
