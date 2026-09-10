package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.Preferences
import kotlinx.coroutines.runBlocking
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
class SpeechModelRoutingTest {
    @Test fun transcriptionUsesConfiguredModelNotHardcodedVersion() = runBlocking {
        val prefs = mock(Preferences::class.java)
        `when`(prefs.geminiInputModel()).thenReturn("gemini-test-audio")
        val vault = mock(SecureVault::class.java)
        `when`(vault.get("gemini")).thenReturn("fixture")
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            assertEquals("/v1beta/models/gemini-test-audio:generateContent", chain.request().url.encodedPath)
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body("{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"hello\"}]}}]}".toResponseBody()).build()
        }.build()
        assertEquals("hello", GeminiStt(ProviderClient(http), vault, prefs).transcribe(ByteArray(32000)))
    }
}
