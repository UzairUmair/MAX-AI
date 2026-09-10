package ai.max.assistant

import ai.max.assistant.core.*
import kotlinx.coroutines.*
import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ProviderDiscoveryTest {
    @Test fun geminiFiltersMethodsAndSpecializedOutputsWithoutInventingVision() {
        val models = ProviderCatalog.parseGemini(JSONObject("""{"models":[{"name":"models/current-chat","supportedGenerationMethods":["generateContent"],"inputTokenLimit":100},{"name":"models/embedding","supportedGenerationMethods":["embedContent"]},{"name":"models/current-tts","supportedGenerationMethods":["generateContent"]}]}"""))
        assertEquals(listOf("current-chat"), models.map { it.id }); assertNull(models.single().capabilities.imageInput)
    }
    @Test fun groqFiltersSpeechAndSafetyAndInactiveModels() {
        val models = ProviderCatalog.parseGroq(JSONObject("""{"data":[{"id":"new-chat","active":true},{"id":"whisper-large"},{"id":"prompt-guard"},{"id":"retired","active":false}]}"""))
        assertEquals(listOf("new-chat"), models.map { it.id }); assertNull(models.single().capabilities.tools)
    }
    @Test fun httpErrorsKeepRateLimitSeparateFromAuthentication() {
        val expected = mapOf(401 to ProviderError.INVALID_API_KEY, 403 to ProviderError.ACCESS_DENIED, 404 to ProviderError.MODEL_NOT_FOUND, 429 to ProviderError.RATE_LIMITED, 500 to ProviderError.PROVIDER_UNAVAILABLE, 400 to ProviderError.BAD_REQUEST)
        expected.forEach { (code, kind) ->
            val response = Response.Builder().request(Request.Builder().url("https://example.com").build()).protocol(Protocol.HTTP_1_1).code(code).message("fixture").header("Retry-After", "12").body("{}".toResponseBody()).build()
            response.use { assertEquals(kind, providerHttpFailure(it).code); assertEquals(12L, providerHttpFailure(it).retryAfterSeconds) }
        }
    }
    @Test fun discoveryPaginatesAndKeepsKeysInHeaders() = runBlocking {
        var count = 0
        val client = ProviderClient(OkHttpClient.Builder().addInterceptor { chain ->
            count++; assertEquals("fixture", chain.request().header("x-goog-api-key")); assertFalse(chain.request().url.toString().contains("fixture"))
            val value = if (count == 1) """{"models":[{"name":"models/a","supportedGenerationMethods":["generateContent"]}],"nextPageToken":"next"}""" else """{"models":[{"name":"models/b","supportedGenerationMethods":["generateContent"]}]}"""
            if (count == 2) assertEquals("next", chain.request().url.queryParameter("pageToken"))
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK").body(value.toResponseBody()).build()
        }.build())
        val vault = mock(SecureVault::class.java); `when`(vault.get("gemini")).thenReturn("fixture")
        assertEquals(2, ProviderCatalog(client, vault).models("gemini").size); assertEquals(2, count)
    }
    @Test fun malformedCatalogAndMissingKeyAreNotSuccess() = runBlocking {
        val vault = mock(SecureVault::class.java)
        assertEquals(ProviderError.NO_API_KEY, (runCatching { ProviderCatalog(ProviderClient(), vault).models("groq") }.exceptionOrNull() as ProviderFailure).code)
        assertTrue(runCatching { ProviderCatalog.parseGroq(JSONObject("{}")) }.isFailure)
    }
    @Test fun networkClassificationDoesNotExposeRawExceptionText() {
        assertEquals(ProviderError.DNS_ERROR, normalizedProviderFailure(java.net.UnknownHostException("secret")).code)
        assertEquals(ProviderError.TIMEOUT, normalizedProviderFailure(java.net.SocketTimeoutException("secret")).code)
        assertFalse(normalizedProviderFailure(java.net.ConnectException("secret")).message!!.contains("secret"))
    }
    @Test fun elevenCatalogFiltersNonTtsAndVoiceSearchPaginates() = runBlocking {
        val vault = mock(SecureVault::class.java); `when`(vault.get("elevenlabs")).thenReturn("fixture-key")
        val requests = mutableListOf<Request>()
        val client = ProviderClient(OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request(); requests.add(request)
            assertEquals("fixture-key", request.header("xi-api-key"))
            assertFalse(request.url.toString().contains("fixture-key"))
            val body = when {
                request.url.encodedPath == "/v1/models" -> """[{"model_id":"speech","can_do_text_to_speech":true},{"model_id":"transcribe","can_do_text_to_speech":false}]"""
                request.url.queryParameter("next_page_token") == null -> """{"voices":[{"voice_id":"one","name":"First"}],"has_more":true,"next_page_token":"page-two"}"""
                else -> """{"voices":[{"voice_id":"two","name":"Second"}],"has_more":false}"""
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("OK").body(body.toResponseBody()).build()
        }.build())
        val catalog = ProviderCatalog(client, vault)
        assertEquals(listOf("speech"), catalog.models("elevenlabs").map { it.id })
        val first = catalog.voices("A & B")
        val second = catalog.voices("A & B", first.next)
        assertEquals("page-two", requests.last().url.queryParameter("next_page_token"))
        assertEquals("A & B", requests.last().url.queryParameter("search"))
        assertEquals("100", requests.last().url.queryParameter("page_size"))
        assertEquals(listOf("one", "two"), (first.voices + second.voices).map { it.id })
        assertNull(second.next)
    }
    @Test fun voicePaginationCannotSilentlyDropAdditionalResults() = runBlocking {
        val vault = mock(SecureVault::class.java); `when`(vault.get("elevenlabs")).thenReturn("fixture")
        val client = ProviderClient(OkHttpClient.Builder().addInterceptor { chain ->
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body("""{"voices":[],"has_more":true}""".toResponseBody()).build()
        }.build())
        val error = runCatching { ProviderCatalog(client, vault).voices() }.exceptionOrNull() as ProviderFailure
        assertEquals(ProviderError.INVALID_RESPONSE, error.code)
    }
}
