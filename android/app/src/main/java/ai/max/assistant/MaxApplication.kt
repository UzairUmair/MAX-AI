package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import ai.max.assistant.voice.*
import android.app.Application
import android.content.Context
import androidx.room.Room
import kotlinx.coroutines.*

class MaxApplication : Application() {
    // Lazy graph keeps the system-bound VoiceInteractionService lightweight.
    val graph by lazy { AppGraph(this) }
}
class AppGraph(context: Context) {
    val database = Room.databaseBuilder(context, MaxDatabase::class.java, "max.db").addMigrations(MaxDatabase.MIGRATION_1_2, MaxDatabase.MIGRATION_2_3, MaxDatabase.MIGRATION_3_4).build()
    val dao = database.dao()
    val preferences = Preferences(context)
    val vault = SecureVault(context)
    val tools = ToolRegistry()
    val network = ProviderClient()
    val connectivity = NetworkMonitor(context)
    val model: ModelProvider = ProviderRegistry(network, vault, preferences)
    val catalog = ProviderCatalog(network, vault)
    val qualification = ProviderQualification(catalog, network, vault, model as ProviderRegistry)
    val speech = TtsManager(network, vault, preferences)
    val scribe = ScribeStt(vault)
    val androidTools = AndroidTools(context)
    val schedule = LocalSchedule(context, dao)
    val web = WebTools(network, vault, model, androidTools)
    val attachments = AttachmentStore(context, network, vault)
    val commands = CommandOrchestrator(dao, preferences, model, tools, androidTools, schedule, web)
    val voice by lazy { AndroidVoiceSessionManager(context, preferences, VoskWakeWordEngine(context), GeminiStt(network, vault, preferences), speech, commands, dao, scribe) }
}
