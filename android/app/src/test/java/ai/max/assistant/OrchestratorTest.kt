package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import org.mockito.Mockito.*

class OrchestratorTest {
    @Test fun disabledMemoryNeverReadOrSent() = runTest {
        val dao = mock(MaxDao::class.java)
        val prefs = mock(Preferences::class.java)
        `when`(prefs.settings).thenReturn(flowOf(Settings(memory = false)))
        var receivedSystem = ""
        val provider = object : ModelProvider {
            override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String { receivedSystem = system; return "Answer" }
        }
        assertEquals("Answer", CommandOrchestrator(dao,prefs,provider,ToolRegistry()).reply("Hello", emptyList()))
        verify(dao, never()).memoryContext()
        assertTrue(receivedSystem.contains("Memory is disabled"))
        assertTrue(receivedSystem.contains("No executable tools"))
    }
    @Test fun whatsappCannotDispatchOrCallModel() = runTest {
        val provider = mock(ModelProvider::class.java)
        val result = CommandOrchestrator(mock(MaxDao::class.java),mock(Preferences::class.java),provider,ToolRegistry()).reply("Send a WhatsApp message", emptyList())
        assertTrue(result.contains("No message or call has been sent"))
        verifyNoInteractions(provider)
    }
    @Test fun providerFailureAndCancellationPropagateWithoutFabricatedAnswer() = runTest {
        val prefs = mock(Preferences::class.java)
        `when`(prefs.settings).thenReturn(flowOf(Settings(memory = false)))
        val failure = ProviderFailure("Provider unavailable")
        val provider = object : ModelProvider { override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String = throw failure }
        try { CommandOrchestrator(mock(MaxDao::class.java),prefs,provider,ToolRegistry()).reply("Hello", emptyList()); fail("Must fail") } catch (e: ProviderFailure) { assertSame(failure,e) }
        val cancelled = object : ModelProvider { override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String = throw CancellationException("Stopped") }
        try { CommandOrchestrator(mock(MaxDao::class.java),prefs,cancelled,ToolRegistry()).reply("Hello", emptyList()); fail("Must cancel") } catch (_: CancellationException) { }
    }
}
