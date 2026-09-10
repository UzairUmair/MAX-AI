package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.flowOf
import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class QualificationFlowTest {
    @Test fun catalogSuccessAloneDoesNotPassQualification() = runBlocking {
        val (qualification, requests) = fixture("groq", true)
        val result = qualification.test("groq", "fixture-chat")
        assertFalse(result.passed); assertEquals(ProviderError.RATE_LIMITED, result.error)
        assertTrue(result.phases.any { it.name == "STREAMING" && it.result == "NOT TESTED" }); assertEquals(2, requests.size)
    }
    @Test fun bothProvidersRequireInferenceAndTerminalStreaming() = runBlocking {
        for (provider in listOf("gemini", "groq")) {
            val (qualification, requests) = fixture(provider, false)
            val result = qualification.test(provider, "fixture-chat")
            assertTrue(result.display(), result.passed); assertEquals(3, requests.size)
            requests.drop(1).forEach { request ->
                val buffer = okio.Buffer(); request.body!!.writeTo(buffer)
                val body = buffer.readUtf8()
                assertTrue(body.contains("Reply exactly with OK.")); assertFalse(body.contains("private history"))
                if (provider == "groq") assertTrue(body.contains("fixture-chat"))
            }
        }
    }
    @Test fun removedModelDoesNotReachInference() = runBlocking {
        val (qualification, requests) = fixture("gemini", false)
        val result = qualification.test("gemini", "removed")
        assertEquals(ProviderError.MODEL_NOT_FOUND, result.error); assertEquals(1, requests.size)
    }
    @Test fun geminiTruncatedStreamIsNotCompleted() = runBlocking {
        val prefs = mock(Preferences::class.java); val vault = mock(SecureVault::class.java)
        `when`(vault.get("gemini")).thenReturn("fixture")
        val client = ProviderClient(OkHttpClient.Builder().addInterceptor { chain ->
            response(chain.request(), 200, "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"partial\"}]}}]}\n\n")
        }.build())
        assertTrue(runCatching { GeminiModel(client, vault, prefs).respondWithModel("fixture", listOf(ModelMessage("user", "test")), "") {} }.exceptionOrNull() is ProviderFailure)
    }
    private fun fixture(provider: String, failInference: Boolean): Pair<ProviderQualification, MutableList<Request>> {
        val requests = mutableListOf<Request>()
        val vault = mock(SecureVault::class.java); `when`(vault.configured(provider)).thenReturn(true); `when`(vault.get(provider)).thenReturn("fixture")
        val prefs = mock(Preferences::class.java); `when`(prefs.settings).thenReturn(flowOf(Settings(provider = provider, model = "fixture-chat")))
        val client = ProviderClient(OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request(); requests += request
            when (requests.size) {
                1 -> response(request, 200, if (provider == "gemini") """{"models":[{"name":"models/fixture-chat","supportedGenerationMethods":["generateContent"]}]}""" else """{"data":[{"id":"fixture-chat"}]}""")
                2 -> if (failInference) response(request, 429, "{}") else response(request, 200, if (provider == "gemini") """{"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}""" else """{"choices":[{"message":{"content":"OK"}}]}""")
                else -> response(request, 200, if (provider == "gemini") "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"OK\"}]},\"finishReason\":\"STOP\"}]}\n\n" else "data: {\"choices\":[{\"delta\":{\"content\":\"OK\"}}]}\n\ndata: [DONE]\n\n")
            }
        }.build())
        return ProviderQualification(ProviderCatalog(client, vault), client, vault, ProviderRegistry(client, vault, prefs)) to requests
    }
    private fun response(request: Request, code: Int, body: String) = Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(code).message("fixture").body(body.toResponseBody()).build()
}
