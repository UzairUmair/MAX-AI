package ai.max.assistant.core

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class SpeechResult(val pcm: ByteArray, val provider: String, val fallbackUsed: Boolean, val primaryFailure: ProviderError? = null)
data class SpeechHealth(val state: String = "NOT_TESTED", val provider: String = "", val fallbackUsed: Boolean = false, val primaryFailure: ProviderError? = null)
/** One response at a time. No timers or background probes; recovery happens on a later request. */
class SpeechFailover(
    private val primary: suspend (String) -> ByteArray,
    private val fallback: suspend (String) -> ByteArray,
    private val fallbackEnabled: suspend () -> Boolean,
    private val now: () -> Long = { System.nanoTime() / 1000000 },
    private val cooldownMs: Long = 60000
) {
    private val mutex = Mutex()
    private var failures = 0
    private var retryAt = 0L
    private var lastFailure: ProviderError? = null
    private val status = MutableStateFlow(SpeechHealth())
    val health = status.asStateFlow()
    suspend fun reset() = mutex.withLock { failures = 0; retryAt = 0; lastFailure = null; status.value = SpeechHealth() }
    suspend fun synthesize(text: String): SpeechResult = mutex.withLock {
        val normalized = text.trim().take(5000)
        require(normalized.isNotBlank()) { "Speech text is empty." }
        val canFallback = fallbackEnabled()
        if (now() >= retryAt || !canFallback) {
            status.value = SpeechHealth(if (failures > 0) "RETRYING" else "SYNTHESIZING", "GOOGLE")
            try {
                val pcm = validPcm(primary(normalized))
                failures = 0; retryAt = 0; lastFailure = null
                status.value = SpeechHealth("HEALTHY", "GOOGLE")
                return@withLock SpeechResult(pcm, "GOOGLE", false)
            } catch (e: CancellationException) { status.value = SpeechHealth("CANCELLED", "GOOGLE"); throw e }
            catch (e: Exception) {
                lastFailure = normalizedProviderFailure(e).code
                failures++
                if (failures >= 2) retryAt = now() + cooldownMs
                status.value = SpeechHealth("DEGRADED", "GOOGLE", primaryFailure = lastFailure)
            }
        }
        if (!canFallback) throw ProviderFailure("Google speech unavailable; fallback is disabled or not configured. Text remains visible.", lastFailure ?: ProviderError.PROVIDER_UNAVAILABLE)
        try {
            val pcm = validPcm(fallback(normalized))
            status.value = SpeechHealth("DEGRADED", "ELEVENLABS", true, lastFailure)
            SpeechResult(pcm, "ELEVENLABS", true, lastFailure)
        } catch (e: CancellationException) { status.value = SpeechHealth("CANCELLED", "ELEVENLABS", true, lastFailure); throw e }
        catch (e: Exception) {
            status.value = SpeechHealth("ERROR", "ELEVENLABS", true, lastFailure)
            throw ProviderFailure("Both speech paths are unavailable. Your answer remains visible. ${normalizedProviderFailure(e).code.name}", normalizedProviderFailure(e).code)
        }
    }
}
fun validPcm(bytes: ByteArray): ByteArray {
    if (bytes.isEmpty() || bytes.size % 2 != 0 || bytes.size > 8 * 1024 * 1024) throw ProviderFailure("Invalid or empty PCM audio.", ProviderError.INVALID_RESPONSE)
    return bytes
}
