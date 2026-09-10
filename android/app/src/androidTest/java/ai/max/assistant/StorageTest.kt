package ai.max.assistant

import ai.max.assistant.data.*
import ai.max.assistant.core.SecureVault
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.first
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class StorageTest {
    @Test fun memoryIsIndependentAndConversationDeletionCascades() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), MaxDatabase::class.java).build()
        try {
            val dao = db.dao(); val chat = Conversation(); dao.save(chat)
            dao.save(Message(conversationId = chat.id, role = "user", content = "Test"))
            assertTrue(dao.memories().first().isEmpty())
            dao.save(Memory(content = "Explicit memory")); dao.delete(chat)
            assertTrue(dao.messages(chat.id).first().isEmpty())
            assertEquals(1, dao.memories().first().size)
        } finally { db.close() }
    }
    @Test fun ciphertextSurvivesVaultRecreation() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val first = SecureVault(context)
        try { first.put("instrumentation-only", "test-secret"); assertEquals("test-secret", SecureVault(context).get("instrumentation-only")) }
        finally { first.put("instrumentation-only", "") }
    }
}
