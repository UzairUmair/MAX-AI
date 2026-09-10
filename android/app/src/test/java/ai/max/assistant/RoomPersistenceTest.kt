package ai.max.assistant

import ai.max.assistant.data.*
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RoomPersistenceTest {
    @Test fun recordsSurviveReopenAndDeletionCascades() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val name = "test-${newId()}.db"
        val memory = Memory(content = "Only explicitly saved memory")
        val chat = Conversation(title = "Persistent chat")
        var database = Room.databaseBuilder(context, MaxDatabase::class.java, name).build()
        try {
            database.dao().save(memory); database.dao().save(chat)
            database.dao().save(Message(conversationId = chat.id, role = "assistant", content = "", status = "pending"))
            database.close()
            database = Room.databaseBuilder(context, MaxDatabase::class.java, name).build()
            assertEquals(memory, database.dao().memories().first().single())
            database.dao().recoverPending()
            assertEquals("failed", database.dao().messages(chat.id).first().single().status)
            database.dao().delete(chat)
            assertTrue(database.dao().messages(chat.id).first().isEmpty())
            assertEquals(1, database.dao().memories().first().size)
        } finally { database.close(); context.deleteDatabase(name) }
    }
}
