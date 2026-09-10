package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModelStore
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.*
import org.junit.Assert.*
import org.junit.Test
import org.mockito.Mockito.*

@OptIn(ExperimentalCoroutinesApi::class)
class ViewModelTest {
    @Test fun failedProviderPersistsRetryStateAndClearsBusy() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        val store = ViewModelStore()
        try {
            val graph = mock(AppGraph::class.java)
            val dao = mock(MaxDao::class.java)
            val preferences = mock(Preferences::class.java)
            val connectivity = mock(NetworkMonitor::class.java)
            val vault = mock(SecureVault::class.java)
            `when`(graph.dao).thenReturn(dao); `when`(graph.preferences).thenReturn(preferences)
            `when`(graph.connectivity).thenReturn(connectivity); `when`(graph.vault).thenReturn(vault)
            `when`(preferences.settings).thenReturn(flowOf(Settings(memory = false)))
            `when`(connectivity.online).thenReturn(flowOf(true))
            `when`(dao.tasks()).thenReturn(flowOf(emptyList()))
            `when`(dao.context("existing")).thenReturn(emptyList())
            `when`(dao.conversation("existing")).thenReturn(Conversation(id = "existing"))
            val provider = object : ModelProvider { override suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String = throw ProviderFailure("Network unavailable") }
            `when`(graph.commands).thenReturn(CommandOrchestrator(dao, preferences, provider, ToolRegistry()))
            val state = SavedStateHandle(mapOf("chatId" to "existing", "draft" to "Hello"))
            val vm = MaxViewModel(graph,state)
            store.put("test", vm)
            vm.awaitInitialization()
            vm.send("Hello")
            advanceUntilIdle()
            assertFalse(vm.busy.value)
            val writes = mockingDetails(dao).invocations.filter { it.method.name == "save" }.mapNotNull { it.arguments.firstOrNull() as? Message }
            assertTrue(writes.any { it.status == "failed" && it.content == "Network unavailable" })
            assertFalse(writes.any { it.role == "assistant" && it.status == "completed" })
            assertEquals("", state.get<String>("draft"))
        } finally { store.clear(); Dispatchers.resetMain() }
    }
}
