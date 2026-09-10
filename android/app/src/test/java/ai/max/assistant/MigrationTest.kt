package ai.max.assistant

import ai.max.assistant.data.*
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MigrationTest {
    @Test fun originalUserDataMigratesWithoutDestruction() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val name = "migration-${newId()}.db"
        val schema = JSONObject(File("schemas/ai.max.assistant.data.MaxDatabase/1.json").readText()).getJSONObject("database")
        context.openOrCreateDatabase(name, 0, null).use { db ->
            val entities = schema.getJSONArray("entities")
            for (i in 0 until entities.length()) {
                val entity = entities.getJSONObject(i)
                val table = entity.getString("tableName")
                db.execSQL(entity.getString("createSql").replace("\${TABLE_NAME}", table))
                val indices = entity.optJSONArray("indices") ?: org.json.JSONArray()
                for (j in 0 until indices.length()) db.execSQL(indices.getJSONObject(j).getString("createSql").replace("\${TABLE_NAME}", table))
            }
            db.execSQL("INSERT INTO Memory(id, content, reason, createdAt) VALUES ('m', 'Saved fact', 'Explicit', 123)")
            db.execSQL("INSERT INTO Contact(id, name, phone, relationship, aliases) VALUES ('c', 'Test', '+12025550101', 'BROTHER', '')")
            db.execSQL("INSERT INTO Task(id, title, completed, dueAt) VALUES ('t', 'Preserve task', 0, 123456)")
            db.version = 1
        }
        val migrated = Room.databaseBuilder(context, MaxDatabase::class.java, name).addMigrations(MaxDatabase.MIGRATION_1_2, MaxDatabase.MIGRATION_2_3, MaxDatabase.MIGRATION_3_4).build()
        try {
            val memory = migrated.dao().memories().first().single()
            assertEquals("Saved fact", memory.content); assertEquals(123L, memory.updatedAt); assertEquals("FACT", memory.category)
            assertEquals("Test", migrated.dao().contacts().first().single().name)
            assertTrue(migrated.dao().automations().first().isEmpty())
            val task = migrated.dao().tasks().first().single()
            assertEquals("NORMAL", task.priority); assertEquals(123456L, task.dueAt)
        } finally { migrated.close(); context.deleteDatabase(name) }
    }
}
