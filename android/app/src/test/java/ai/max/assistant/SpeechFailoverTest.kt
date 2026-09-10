package ai.max.assistant

import ai.max.assistant.core.*
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class SpeechFailoverTest {
    @Test fun primarySuccessDoesNotCallFallback() = runBlocking {
        var fallback = 0
        val engine = SpeechFailover({ byteArrayOf(1, 0) }, { fallback++; byteArrayOf(2, 0) }, { true })
        assertFalse(engine.synthesize("hello").fallbackUsed); assertEquals(0, fallback)
    }
    @Test fun failuresOpenCircuitThenPrimaryRecoversOnNextEligibleRequest() = runBlocking {
        var clock = 0L; var calls = 0; var broken = true
        val engine = SpeechFailover({ calls++; if (broken) throw ProviderFailure("timeout", ProviderError.TIMEOUT); byteArrayOf(1, 0) }, { byteArrayOf(2, 0) }, { true }, { clock }, 100)
        repeat(3) { assertTrue(engine.synthesize("same text").fallbackUsed) }
        assertEquals(2, calls); assertEquals(ProviderError.TIMEOUT, engine.health.value.primaryFailure)
        broken = false; clock = 101
        assertFalse(engine.synthesize("recovered").fallbackUsed); assertEquals(3, calls); assertEquals("HEALTHY", engine.health.value.state)
    }
    @Test fun bothFailSafelyAndPreserveTheSameNormalizedText() = runBlocking {
        var first = ""; var second = ""
        val engine = SpeechFailover({ first = it; byteArrayOf() }, { second = it; throw ProviderFailure("denied", ProviderError.INVALID_API_KEY) }, { true })
        val failure = runCatching { engine.synthesize("  Hello  ") }.exceptionOrNull()
        assertTrue(failure is ProviderFailure); assertEquals("Hello", first); assertEquals(first, second); assertEquals("ERROR", engine.health.value.state)
    }
    @Test fun cancellationNeverTriggersFallback() = runBlocking {
        var fallback = false
        val engine = SpeechFailover({ throw CancellationException("cancel") }, { fallback = true; byteArrayOf(1, 0) }, { true })
        assertTrue(runCatching { engine.synthesize("hello") }.exceptionOrNull() is CancellationException); assertFalse(fallback)
        assertEquals("CANCELLED", engine.health.value.state)
    }
    @Test fun disabledFallbackIsNotCalled() = runBlocking {
        var fallback = false
        val engine = SpeechFailover({ throw ProviderFailure("offline") }, { fallback = true; byteArrayOf(1, 0) }, { false })
        assertTrue(runCatching { engine.synthesize("hello") }.isFailure); assertFalse(fallback)
    }
}
