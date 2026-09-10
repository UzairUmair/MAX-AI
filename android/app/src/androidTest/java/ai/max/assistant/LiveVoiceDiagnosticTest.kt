package ai.max.assistant

import ai.max.assistant.core.*
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Opt-in only: credentials remain inside the installed app; no microphone or user content. */
class LiveVoiceDiagnosticTest {
    @Test fun syntheticInputAndReply() = runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("maxLiveDiagnostic") == "true")
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as MaxApplication
        val g = app.graph
        try { GeminiStt(g.network, g.vault, g.preferences).transcribe(ByteArray(32000)) }
        catch (e: ProviderFailure) { throw AssertionError("STT: ${e.code} HTTP ${e.httpStatus}") }
        try { g.model.respond(listOf(ModelMessage("user", "Reply only OK.")), "Synthetic connection test. No tools.") {} }
        catch (e: ProviderFailure) { throw AssertionError("CHAT: ${e.code} HTTP ${e.httpStatus}") }
    }
}
