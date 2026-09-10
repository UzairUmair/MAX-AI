package ai.max.assistant.core

import kotlinx.coroutines.*
import okhttp3.Request
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.*

data class QualificationPhase(val name: String, val result: String)
data class ProviderTestResult(val provider: String, val model: String, val phases: List<QualificationPhase>, val latencyMs: Long, val testedAt: Long, val error: ProviderError? = null, val retryAfterSeconds: Long? = null) {
    val passed get() = error == null && phases.any { it.name == "STREAMING" && it.result == "PASS" }
    fun display() = "$provider · $model\n" + phases.joinToString("\n") { "${it.name}: ${it.result}" } + "\n${latencyMs} ms · historical test, not continuous health" + (error?.let { "\n${it.name}" } ?: "")
}
class ProviderQualification(private val catalog: ProviderCatalog, private val client: ProviderClient, private val vault: SecureVault, private val registry: ProviderRegistry) {
    suspend fun test(provider: String, model: String): ProviderTestResult {
        val phases = mutableListOf<QualificationPhase>()
        val started = System.nanoTime()
        var phase = "CONFIGURATION"
        try {
            withContext(Dispatchers.IO) { if (!vault.configured(provider)) throw ProviderFailure("Save an API key first.", ProviderError.NO_API_KEY) }
            phases += QualificationPhase(phase, "PASS")
            if (provider !in setOf("gemini", "groq")) {
                // Other adapters qualify using the same real synthetic stream as chat,
                // without pretending they support the Gemini/Groq catalog protocol.
                phase = "STREAMING"
                providerDeadline(45000) { registry.respondFor(provider, model, listOf(ModelMessage("user", "Reply exactly with OK.")), "Synthetic connectivity test. No tools.") {} }
                phases += QualificationPhase(phase, "PASS")
                return ProviderTestResult(provider, model, phases, (System.nanoTime() - started) / 1000000, System.currentTimeMillis())
            }
            phase = "MODEL LIST / AUTHENTICATION"
            val models = catalog.models(provider)
            phases += QualificationPhase(phase, "PASS")
            phase = "SELECTED MODEL"
            if (models.none { it.id == model }) throw ProviderFailure("Selected model is unavailable. Refresh and choose a model.", ProviderError.MODEL_NOT_FOUND)
            phases += QualificationPhase(phase, "PASS")
            phase = "INFERENCE"
            tinyInference(provider, model)
            phases += QualificationPhase(phase, "PASS")
            phase = "STREAMING"
            providerDeadline(45000) { registry.respondFor(provider, model, listOf(ModelMessage("user", "Reply exactly with OK.")), "Synthetic connectivity test. No tools.") {} }
            phases += QualificationPhase(phase, "PASS")
            return ProviderTestResult(provider, model, phases, (System.nanoTime() - started) / 1000000, System.currentTimeMillis())
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            val error = normalizedProviderFailure(e)
            phases += QualificationPhase(phase, error.code.name)
            for (pending in listOf("SELECTED MODEL", "INFERENCE", "STREAMING")) if (phases.none { it.name == pending }) phases += QualificationPhase(pending, "NOT TESTED")
            return ProviderTestResult(provider, model, phases, (System.nanoTime() - started) / 1000000, System.currentTimeMillis(), error.code, error.retryAfterSeconds)
        }
    }
    private suspend fun tinyInference(provider: String, model: String) = providerDeadline(30000) { withContext(Dispatchers.IO) {
        val key = vault.get(provider) ?: throw ProviderFailure("No key.", ProviderError.NO_API_KEY)
        val phrase = "Reply exactly with OK."
        val body: JSONObject
        val request: Request.Builder
        if (provider == "gemini") {
            require(Regex("[A-Za-z0-9._-]+").matches(model))
            body = JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", JSONArray().put(JSONObject().put("text", phrase)))))
                .put("generationConfig", JSONObject().put("maxOutputTokens", 256))
            request = Request.Builder().url("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent").header("x-goog-api-key", key)
        } else if (provider == "groq") {
            body = JSONObject().put("model", model).put("stream", false).put("max_completion_tokens", 256).put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", phrase)))
            request = Request.Builder().url("https://api.groq.com/openai/v1/chat/completions").header("Authorization", "Bearer $key")
        } else throw ProviderFailure("Staged qualification is enabled for Gemini and Groq.", ProviderError.MODEL_NOT_SUPPORTED)
        val value = JSONObject(client.getJson(request.post(body.toString().toRequestBody("application/json".toMediaType())).build()))
        val text = if (provider == "gemini") value.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optString("text")
            else value.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content")
        if (text.isNullOrBlank()) throw ProviderFailure("Inference returned no visible text.", ProviderError.INVALID_RESPONSE)
    } }
}
