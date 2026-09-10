package ai.max.assistant.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow
import java.util.UUID

fun newId(): String = UUID.randomUUID().toString()
@Entity data class Memory(@PrimaryKey val id: String = newId(), val content: String, val reason: String = "You explicitly saved this memory.", val createdAt: Long = System.currentTimeMillis(), @ColumnInfo(defaultValue = "'FACT'") val category: String = "FACT", @ColumnInfo(defaultValue = "0") val updatedAt: Long = System.currentTimeMillis())
@Entity(indices = [Index(value = ["phone"], unique = true)]) data class Contact(@PrimaryKey val id: String = newId(), val name: String, val phone: String, val relationship: String = "OTHER", val aliases: String = "", @ColumnInfo(defaultValue = "''") val notes: String = "", @ColumnInfo(defaultValue = "0") val createdAt: Long = System.currentTimeMillis(), @ColumnInfo(defaultValue = "0") val updatedAt: Long = System.currentTimeMillis())
@Entity data class Conversation(@PrimaryKey val id: String = newId(), val title: String = "New conversation", val updatedAt: Long = System.currentTimeMillis(), val pinned: Boolean = false, val archived: Boolean = false)
@Entity(foreignKeys = [ForeignKey(entity = Conversation::class, parentColumns = ["id"], childColumns = ["conversationId"], onDelete = ForeignKey.CASCADE)], indices = [Index("conversationId")])
data class Message(@PrimaryKey val id: String = newId(), val conversationId: String, val role: String, val content: String, val status: String = "completed", val timestamp: Long = System.currentTimeMillis())
@Entity data class ActivityEvent(@PrimaryKey val id: String = newId(), val title: String, val detail: String = "", val category: String = "MAX Actions", val attention: Boolean = false, val timestamp: Long = System.currentTimeMillis())
@Entity data class Task(@PrimaryKey val id: String = newId(), val title: String, val completed: Boolean = false, val dueAt: Long? = null, @ColumnInfo(defaultValue = "'NORMAL'") val priority: String = "NORMAL")
@Entity data class Automation(@PrimaryKey val id: String = newId(), val name: String, val action: String = "NOTIFY", val content: String = "", val intervalMinutes: Long = 1440, val enabled: Boolean = false, val lastRun: Long = 0, val lastStatus: String = "Never run")

@Dao interface MaxDao {
    @Query("SELECT * FROM Memory WHERE content LIKE '%' || :query || '%' ORDER BY createdAt DESC LIMIT :limit") fun memories(query: String = "", limit: Int = 100): Flow<List<Memory>>
    @Query("SELECT * FROM Memory ORDER BY createdAt DESC LIMIT 30") suspend fun memoryContext(): List<Memory>
    @Query("SELECT * FROM Memory ORDER BY id LIMIT :limit OFFSET :offset") suspend fun memoryPage(offset: Int, limit: Int = 200): List<Memory>
    @Query("SELECT * FROM Contact ORDER BY id LIMIT :limit OFFSET :offset") suspend fun contactPage(offset: Int, limit: Int = 200): List<Contact>
    @Query("SELECT * FROM Message WHERE timestamp >= :from AND timestamp < :until AND status = 'completed' AND content LIKE '%' || :topic || '%' ORDER BY timestamp DESC LIMIT 24") suspend fun recall(from: Long, until: Long, topic: String): List<Message>
    @Upsert suspend fun save(memory: Memory)
    @Delete suspend fun delete(memory: Memory)
    @Query("DELETE FROM Memory") suspend fun clearMemories()
    @Query("SELECT * FROM Contact WHERE name LIKE '%' || :query || '%' OR aliases LIKE '%' || :query || '%' OR phone LIKE '%' || :query || '%' ORDER BY name LIMIT :limit") fun contacts(query: String = "", limit: Int = 100): Flow<List<Contact>>
    @Upsert suspend fun save(contact: Contact)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun importContacts(contacts: List<Contact>): List<Long>
    @Delete suspend fun delete(contact: Contact)
    @Query("SELECT * FROM Conversation WHERE archived = :archived AND title LIKE '%' || :query || '%' ORDER BY pinned DESC, updatedAt DESC LIMIT :limit") fun conversations(query: String = "", archived: Boolean = false, limit: Int = 100): Flow<List<Conversation>>
    @Query("SELECT * FROM Conversation WHERE id = :id") suspend fun conversation(id: String): Conversation?
    @Upsert suspend fun save(conversation: Conversation)
    @Delete suspend fun delete(conversation: Conversation)
    @Query("SELECT * FROM Message WHERE conversationId = :id ORDER BY timestamp DESC, rowid DESC LIMIT 100") fun messages(id: String): Flow<List<Message>>
    @Query("SELECT * FROM Message WHERE conversationId = :id AND status = 'completed' ORDER BY timestamp DESC, rowid DESC LIMIT 24") suspend fun context(id: String): List<Message>
    @Upsert suspend fun save(message: Message)
    @Query("UPDATE Message SET status = 'failed', content = 'The previous request was interrupted. Tap Retry.' WHERE status = 'pending'") suspend fun recoverPending()
    @Query("SELECT * FROM ActivityEvent WHERE (:category = 'All' OR category = :category OR (:category = 'Needs Attention' AND attention = 1)) ORDER BY timestamp DESC LIMIT :limit") fun activity(category: String = "All", limit: Int = 100): Flow<List<ActivityEvent>>
    @Insert suspend fun record(event: ActivityEvent)
    @Query("SELECT * FROM Task ORDER BY completed, dueAt") fun tasks(): Flow<List<Task>>
    @Query("SELECT * FROM Task WHERE id = :id") suspend fun task(id: String): Task?
    @Upsert suspend fun save(task: Task)
    @Delete suspend fun delete(task: Task)
    @Query("SELECT * FROM Automation ORDER BY name") fun automations(): Flow<List<Automation>>
    @Query("SELECT * FROM Automation WHERE id = :id") suspend fun automation(id: String): Automation?
    @Upsert suspend fun save(automation: Automation)
    @Delete suspend fun delete(automation: Automation)
    @Query("UPDATE Automation SET lastRun = :time, lastStatus = :status WHERE id = :id") suspend fun automationResult(id: String, time: Long, status: String)
}
@Database(entities = [Memory::class, Contact::class, Conversation::class, Message::class, ActivityEvent::class, Task::class, Automation::class], version = 4, exportSchema = true)
abstract class MaxDatabase : RoomDatabase() {
    abstract fun dao(): MaxDao
    companion object {
        val MIGRATION_3_4 = object : androidx.room.migration.Migration(3, 4) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE Task ADD COLUMN priority TEXT NOT NULL DEFAULT 'NORMAL'")
            }
        }
        val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("CREATE TABLE IF NOT EXISTS Automation (id TEXT NOT NULL, name TEXT NOT NULL, action TEXT NOT NULL, content TEXT NOT NULL, intervalMinutes INTEGER NOT NULL, enabled INTEGER NOT NULL, lastRun INTEGER NOT NULL, lastStatus TEXT NOT NULL, PRIMARY KEY(id))")
            }
        }
        val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE Memory ADD COLUMN category TEXT NOT NULL DEFAULT 'FACT'")
                db.execSQL("ALTER TABLE Memory ADD COLUMN updatedAt INTEGER NOT NULL DEFAULT 0")
                db.execSQL("UPDATE Memory SET updatedAt = createdAt")
                db.execSQL("ALTER TABLE Contact ADD COLUMN notes TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE Contact ADD COLUMN createdAt INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE Contact ADD COLUMN updatedAt INTEGER NOT NULL DEFAULT 0")
            }
        }
    }
}
