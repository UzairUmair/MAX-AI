package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import kotlinx.coroutines.runBlocking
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
class ProviderRegistryTest {
    @Test fun allPortableProtocolsStreamAndComplete() = runBlocking {
        for (id in listOf("openai", "anthropic", "groq", "xai")) {
            val definition = modelProviders.first { it.id == id }
            val prefs = mock(Preferences::class.java)
            `when`(prefs.settings).thenReturn(flowOf(Settings(provider = id, model = definition.defaultModel)))
            val vault = mock(SecureVault::class.java)
            `when`(vault.get(id)).thenReturn("fixture-key-not-a-credential")
            val stream = when (id) {
                "openai" -> "data: {\"type\":\"response.output_text.delta\",\"delta\":\"Hello\"}\n\ndata: {\"type\":\"response.completed\"}\n\n"
                "anthropic" -> "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"Hello\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n"
                else -> "data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"}}]}\n\ndata: [DONE]\n\n"
            }
            val http = OkHttpClient.Builder().addInterceptor { chain ->
                assertEquals(definition.endpoint, chain.request().url.toString())
                Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK").body(stream.toResponseBody()).build()
            }.build()
            val registry = ProviderRegistry(ProviderClient(http), vault, prefs)
            var delta = ""
            assertEquals("Hello", registry.respond(listOf(ModelMessage("user", "Hello")), "test") { delta = it })
            assertEquals("Hello", delta)
            assertEquals("Verified for chat", registry.health.value[id]?.state)
        }
    }
    @Test fun truncatedStreamIsNotReportedAsComplete() = runBlocking {
        val prefs = mock(Preferences::class.java); `when`(prefs.settings).thenReturn(flowOf(Settings(provider = "openai", model = "test")))
        val vault = mock(SecureVault::class.java); `when`(vault.get("openai")).thenReturn("fixture")
        val http = OkHttpClient.Builder().addInterceptor { chain -> Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK").body("data: {\"type\":\"response.output_text.delta\",\"delta\":\"Partial\"}\n\n".toResponseBody()).build() }.build()
        val registry = ProviderRegistry(ProviderClient(http), vault, prefs)
        try { registry.respond(listOf(ModelMessage("user", "Hello")), "test") {}; fail("Truncated stream must fail") } catch (_: ProviderFailure) { }
        assertEquals("Needs attention", registry.health.value["openai"]?.state)
    }
}
