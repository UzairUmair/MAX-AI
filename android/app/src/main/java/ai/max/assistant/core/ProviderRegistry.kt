package ai.max.assistant.core

import ai.max.assistant.data.Preferences
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import okhttp3.Request
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

data class ProviderDefinition(val id: String, val title: String, val defaultModel: String, val endpoint: String)
val modelProviders = listOf(
    ProviderDefinition("gemini", "Google Gemini", "gemini-2.5-flash", "https://generativelanguage.googleapis.com/v1beta"),
    ProviderDefinition("openai", "OpenAI", "gpt-5.6-terra", "https://api.openai.com/v1/responses"),
    ProviderDefinition("anthropic", "Anthropic", "claude-sonnet-4-6", "https://api.anthropic.com/v1/messages"),
    ProviderDefinition("groq", "Groq", "openai/gpt-oss-120b", "https://api.groq.com/openai/v1/chat/completions"),
    ProviderDefinition("xai", "xAI", "grok-4.6", "https://api.x.ai/v1/chat/completions")
)
data class ProviderHealth(val state: String = "Not tested", val checkedAt: Long = 0)
class ProviderRegistry(private val client: ProviderClient, private val vault: SecureVault, private val prefs: Preferences) : ModelProvider {
    private val states = MutableStateFlow<Map<String, ProviderHealth>>(emptyMap())
    val health = states.asStateFlow()
    override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String {
        val config = prefs.settings.first()
        return respondFor(config.provider, config.model, messages, system, onDelta)
    }
    suspend fun respondFor(provider: String, model: String, messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String {
        val definition = modelProviders.firstOrNull { it.id == provider } ?: throw ProviderFailure("Select a supported provider.")
        states.update { it + (definition.id to ProviderHealth("Connecting")) }
        try {
            val result = providerDeadline(90000) {
                if (definition.id == "gemini") GeminiModel(client, vault, prefs).respondWithModel(model, messages, system, onDelta)
                else stream(definition, model, messages, system, onDelta)
            }
            states.update { it + (definition.id to ProviderHealth("Verified for chat", System.currentTimeMillis())) }
            return result
        } catch (e: CancellationException) {
            states.update { it + (definition.id to ProviderHealth(if (e is TimeoutCancellationException) "Timed out" else "Cancelled", System.currentTimeMillis())) }
            throw e
        } catch (e: Exception) {
            states.update { it + (definition.id to ProviderHealth("Needs attention", System.currentTimeMillis())) }
            throw e
        }
    }
    private suspend fun stream(definition: ProviderDefinition, model: String, messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit) = withContext(Dispatchers.IO) {
        require(model.isNotBlank() && model.length <= 160 && !model.any(Char::isWhitespace)) { "Enter a valid provider model ID." }
        val key = vault.get(definition.id) ?: throw ProviderFailure("Configure ${definition.title} in AI & Models.")
        val content = JSONArray().apply { messages.forEach { put(JSONObject().put("role", if (it.role == "assistant") "assistant" else "user").put("content", it.text)) } }
        val body = JSONObject().put("model", model).put("stream", true)
        val request = Request.Builder().url(definition.endpoint)
        when (definition.id) {
            "openai" -> { body.put("instructions", system).put("input", content).put("store", false).put("max_output_tokens", 4096); request.header("Authorization", "Bearer $key") }
            "anthropic" -> { body.put("system", system).put("messages", content).put("max_tokens", 4096); request.header("x-api-key", key).header("anthropic-version", "2023-06-01") }
            else -> { body.put("messages", JSONArray().put(JSONObject().put("role", "system").put("content", system)).apply { for (i in 0 until content.length()) put(content.get(i)) }); request.header("Authorization", "Bearer $key") }
        }
        client.read(request.post(body.toString().toRequestBody("application/json".toMediaType())).build()) { response ->
            if (!response.isSuccessful) throw providerHttpFailure(response)
            val source = response.body?.source() ?: throw ProviderFailure("Empty provider response.")
            val output = StringBuilder()
            var completed = false
            while (!source.exhausted()) {
                ensureActive()
                val line = source.readUtf8LineStrict(1048576)
                if (!line.startsWith("data:")) continue
                val data = line.substringAfter(':').trim()
                if (data == "[DONE]") { completed = true; break }
                if (data.isBlank()) continue
                val event = JSONObject(data)
                if (event.has("error") || event.optString("type") in setOf("error", "response.failed", "response.incomplete")) throw ProviderFailure("${definition.title} could not complete this response. Retry or select another model.")
                val delta = when (definition.id) {
                    "openai" -> { if (event.optString("type") == "response.completed") completed = true; if (event.optString("type") == "response.output_text.delta") event.optString("delta") else "" }
                    "anthropic" -> { if (event.optString("type") == "message_stop") completed = true; event.optJSONObject("delta")?.takeIf { it.optString("type") == "text_delta" }?.optString("text").orEmpty() }
                    else -> event.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("delta")?.optString("content").orEmpty()
                }
                if (delta.isNotEmpty()) { output.append(delta); if (output.length > 120000) throw ProviderFailure("Response exceeded MAX's safe display limit."); onDelta(output.toString()) }
            }
            if (!completed || output.isBlank()) throw ProviderFailure("Response interrupted or empty. Retry to generate a complete answer.")
            output.toString()
        }
    }
}
