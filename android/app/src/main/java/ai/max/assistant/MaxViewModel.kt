package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import android.content.Context
import android.provider.ContactsContract
import androidx.lifecycle.*
import androidx.work.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import java.util.concurrent.TimeUnit

@OptIn(ExperimentalCoroutinesApi::class)
class MaxViewModel(val graph: AppGraph, private val saved: SavedStateHandle) : ViewModel() {
    private val started = SharingStarted.WhileSubscribed(5000)
    val settings = graph.preferences.settings.stateIn(viewModelScope, started, Settings(onboarding = true))
    val online = graph.connectivity.online.stateIn(viewModelScope, started, false)
    val query = saved.getStateFlow("query", "")
    private val limit = MutableStateFlow(100)
    val archived = MutableStateFlow(false)
    val filter = MutableStateFlow("All")
    val memories = combine(query, limit) { q, n -> q to n }.flatMapLatest { graph.dao.memories(it.first, it.second) }.stateIn(viewModelScope, started, emptyList())
    val contacts = combine(query, limit) { q, n -> q to n }.flatMapLatest { graph.dao.contacts(it.first, it.second) }.stateIn(viewModelScope, started, emptyList())
    val chats = combine(query, archived, limit) { q, a, n -> Triple(q,a,n) }.flatMapLatest { graph.dao.conversations(it.first,it.second,it.third) }.stateIn(viewModelScope, started, emptyList())
    val activity = combine(filter, limit) { f,n -> f to n }.flatMapLatest { graph.dao.activity(it.first,it.second) }.stateIn(viewModelScope, started, emptyList())
    val tasks = graph.dao.tasks().stateIn(viewModelScope, started, emptyList())
    val automations by lazy { graph.dao.automations().stateIn(viewModelScope, started, emptyList()) }
    fun saveAutomation(context: Context, value: Automation) = work {
        require(value.name.isNotBlank() && value.action in automationActions && value.intervalMinutes >= 15) { "Enter a name and an interval of at least 15 minutes." }
        graph.dao.save(value); scheduleAutomation(context, value)
        graph.dao.record(ActivityEvent(title = "Routine saved", detail = value.name, category = "Automations"))
    }
    fun deleteAutomation(context: Context, value: Automation) = work {
        WorkManager.getInstance(context).cancelUniqueWork("routine-${value.id}")
        WorkManager.getInstance(context).cancelUniqueWork("manual-routine-${value.id}")
        graph.dao.delete(value)
    }
    val chatId = saved.getStateFlow("chatId", "")
    val messages = chatId.flatMapLatest(graph.dao::messages).stateIn(viewModelScope, started, emptyList())
    val draft = saved.getStateFlow("draft", "")
    val attachmentName = saved.getStateFlow("attachmentName", "")
    val attaching = MutableStateFlow(false)
    val storedAttachments = MutableStateFlow<List<Attachment>>(emptyList())
    fun refreshAttachments() = work { storedAttachments.value = graph.attachments.list() }
    fun reuseAttachment(value: Attachment): Boolean {
        if (busy.value || attaching.value) { message("Wait for the current request first."); return false }
        saved["attachmentId"] = value.id; saved["attachmentName"] = value.name
        draft("Analyze this file.")
        return true
    }
    fun deleteAttachment(value: Attachment) = work {
        require(!busy.value && !attaching.value) { "Wait for the current request before deleting files." }
        graph.attachments.delete(value.id)
        if (saved.get<String>("attachmentId") == value.id) clearAttachment()
        storedAttachments.value = graph.attachments.list()
        notice.value = "Attachment deleted from this device. Existing analysis messages remain in chat history."
    }
    fun attach(context: Context, uri: android.net.Uri) = work {
        if (busy.value || attaching.value) { notice.value = "Wait for the current request first."; return@work }
        attaching.value = true
        try {
        val attachment = graph.attachments.import(uri)
        saved["attachmentId"] = attachment.id; saved["attachmentName"] = attachment.name
        if (draft.value.isBlank()) draft("Analyze this file.")
        notice.value = "${attachment.name} attached locally. Sending uploads it to Gemini for analysis."
        } finally { attaching.value = false }
    }
    fun clearAttachment() { saved["attachmentId"] = ""; saved["attachmentName"] = "" }
    val notice = MutableStateFlow<String?>(null)
    val busy = MutableStateFlow(false)
    val streaming = MutableStateFlow("")
    val providerStatus = MutableStateFlow("Not configured")
    val discoveredModels = MutableStateFlow<List<ModelDescriptor>>(emptyList())
    val qualificationResult = MutableStateFlow("")
    val qualificationPassed = MutableStateFlow<Boolean?>(null)
    val providerTesting = MutableStateFlow(false)
    val speechModels = MutableStateFlow<List<ModelDescriptor>>(emptyList())
    val elevenVoices = MutableStateFlow<List<VoiceDescriptor>>(emptyList())
    val speechTestResult = MutableStateFlow("NOT TESTED")
    val googleFailureSimulation = MutableStateFlow(false)
    val voiceNextPage = MutableStateFlow<String?>(null)
    private var voiceSearch = ""
    private var speechJob: Job? = null
    fun cancelSpeechTest() { speechJob?.cancel() }
    fun refreshSpeechModels() { speechJob?.cancel(); speechJob = work { speechModels.value = graph.catalog.models("elevenlabs") } }
    fun refreshVoices(query: String = "", more: Boolean = false) {
        speechJob?.cancel()
        speechJob = work {
            val search = if (more) voiceSearch else query
            val page = graph.catalog.voices(search, if (more) voiceNextPage.value else null)
            elevenVoices.value = if (more) (elevenVoices.value + page.voices).distinctBy { it.id } else page.voices
            voiceSearch = search; voiceNextPage.value = page.next
        }
    }
    fun testStt() {
        speechJob?.cancel(); speechTestResult.value = "Testing Scribe handshake…"
        speechJob = work {
            try { graph.voice.runDiagnostic { speechTestResult.value = graph.scribe.testConnection() } }
            catch (e: CancellationException) { speechTestResult.value = "Test cancelled"; throw e }
            catch (e: Exception) { speechTestResult.value = normalizedProviderFailure(e).code.name; throw e }
        }
    }
    fun testSpeech(provider: String) {
        speechJob?.cancel(); speechTestResult.value = "Testing $provider speech…"
        speechJob = work {
            try { graph.voice.testSpeech { graph.speech.testVoice(provider) }; speechTestResult.value = "$provider synthesis/playback completed. Confirm audibility on the device." }
            catch (e: CancellationException) { speechTestResult.value = "Test cancelled"; throw e }
            catch (e: Exception) { speechTestResult.value = normalizedProviderFailure(e).code.name; throw e }
        }
    }
    fun simulateGoogleFailure(value: Boolean) = work { graph.speech.simulateGoogleFailure(value); googleFailureSimulation.value = value }
    private var providerGeneration = 0L
    private var providerJob: Job? = null
    fun cancelProviderTest() { providerGeneration++; providerJob?.cancel(); providerTesting.value = false }
    fun refreshModels() = runProviderDiagnostic(false)
    private fun runProviderDiagnostic(test: Boolean) {
        cancelProviderTest()
        if (test) qualificationPassed.value = null
        val generation = providerGeneration
        providerTesting.value = true
        providerJob = work {
            val config = graph.preferences.settings.first()
            try {
                if (test) {
                    val result = graph.qualification.test(config.provider, config.model)
                    if (generation != providerGeneration) return@work
                    qualificationResult.value = result.display()
                    qualificationPassed.value = result.passed
                    providerStatus.value = if (result.passed) "Tested · ${result.latencyMs} ms" else result.error?.name ?: "Not tested"
                    graph.preferences.diagnostic(config.provider, "Last manual test: ${java.time.Instant.ofEpochMilli(result.testedAt)}\n${result.display()}")
                } else {
                    val models = graph.catalog.models(config.provider)
                    if (generation != providerGeneration) return@work
                    discoveredModels.value = models
                    providerStatus.value = if (models.any { it.id == config.model }) "Catalog loaded · inference not tested" else "MODEL UNAVAILABLE · choose a model"
                }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { if (generation == providerGeneration) { if (test) qualificationPassed.value = false; providerStatus.value = normalizedProviderFailure(e).code.name; qualificationResult.value = normalizedProviderFailure(e).message.orEmpty() } }
            finally { if (generation == providerGeneration) providerTesting.value = false }
        }
    }
    private var chatJob: Job? = null
    private val initialization = work { graph.dao.recoverPending(); refreshProvider() }
    internal suspend fun awaitInitialization() = initialization.join()
    fun search(value: String) { saved["query"] = value; limit.value = 100 }
    fun more() { limit.value += 100 }
    fun draft(value: String) { saved["draft"] = value }
    fun selectChat(id: String) { saved["chatId"] = id }
    fun message(text: String) { notice.value = text }
    fun work(action: suspend () -> Unit) = viewModelScope.launch {
        try { action() } catch (e: CancellationException) { throw e } catch (e: Exception) { notice.value = (e as? ProviderFailure)?.message ?: e.message?.takeIf { e is IllegalArgumentException } ?: "That action could not finish. Please try again." }
    }
    fun preference(key: String, value: String): Job {
        if (key == "model") { cancelProviderTest(); qualificationPassed.value = null; qualificationResult.value = ""; providerStatus.value = "Model changed · not tested" }
        return work { graph.preferences.set(key, value) }
    }
    fun preference(key: String, value: Boolean) = work { graph.preferences.set(key, value) }
    fun speed(value: Float) = work { graph.preferences.speed(value) }
    private suspend fun refreshProvider(generation: Long = providerGeneration) {
        val status = withContext(Dispatchers.IO) { if (graph.vault.configured(graph.preferences.settings.first().provider)) "Key saved • not tested" else "Not configured" }
        if (generation == providerGeneration) providerStatus.value = status
    }
    fun selectProvider(id: String) {
        cancelProviderTest(); qualificationPassed.value = null; discoveredModels.value = emptyList(); qualificationResult.value = ""
        val generation = providerGeneration
        work {
            val definition = modelProviders.first { it.id == id }
            graph.preferences.provider(id, definition.defaultModel)
            if (generation == providerGeneration) {
                refreshProvider(generation)
                val historical = graph.preferences.lastDiagnostic(id)
                if (generation == providerGeneration) qualificationResult.value = historical
            }
        }
    }
    fun saveKey(provider: String, key: String): Job {
        cancelProviderTest(); qualificationPassed.value = null; qualificationResult.value = ""; discoveredModels.value = emptyList()
        val generation = providerGeneration
        return work {
            withContext(Dispatchers.IO) { graph.vault.put(provider, key) }
            refreshProvider(generation)
            notice.value = "Credential saved securely"
        }
    }
    fun testProvider() = runProviderDiagnostic(true)
    fun saveMemory(content: String, old: Memory? = null, category: String = old?.category ?: "FACT") = work {
        require(content.isNotBlank()) { "Enter a memory first." }
        require(category in listOf("FACT", "PREFERENCE", "PERSON", "PROJECT", "GOAL"))
        graph.dao.save(old?.copy(content = content.trim(), category = category, updatedAt = System.currentTimeMillis()) ?: Memory(content = content.trim(), category = category))
        graph.dao.record(ActivityEvent(title = if (old == null) "Memory saved" else "Memory updated", category = "MAX Actions"))
    }
    fun deleteMemory(memory: Memory) = work { graph.dao.delete(memory); graph.dao.record(ActivityEvent(title = "Memory deleted")) }
    fun clearMemory() = work { graph.dao.clearMemories(); graph.dao.record(ActivityEvent(title = "All memories deleted")) }
    fun saveContact(name: String, phone: String, relationship: String, aliases: String, old: Contact? = null, notes: String = old?.notes.orEmpty()) = work {
        require(name.isNotBlank()) { "Enter a name." }
        val number = normalizePhone(phone) ?: throw IllegalArgumentException("Use an international number, for example +92…, or a Pakistani 03… number.")
        graph.dao.save(old?.copy(name = name.trim(), phone = number, relationship = relationship, aliases = aliases, notes = notes, updatedAt = System.currentTimeMillis()) ?: Contact(name = name.trim(), phone = number, relationship = relationship, aliases = aliases, notes = notes))
        graph.dao.record(ActivityEvent(title = "Contact saved"))
    }
    fun deleteContact(contact: Contact) = work { graph.dao.delete(contact) }
    val contactImport = MutableStateFlow<List<Contact>?>(null)
    fun cancelImport() { contactImport.value = null }
    fun importSelected(ids: Set<String>) = work {
        val selected = contactImport.value.orEmpty().filter { it.id in ids }
        require(selected.isNotEmpty()) { "Select contacts to import." }
        val inserted = graph.dao.importContacts(selected).count { it != -1L }
        contactImport.value = null
        graph.dao.record(ActivityEvent(title = "Android contacts imported", detail = "$inserted added; existing numbers preserved"))
        notice.value = "$inserted contacts imported."
    }
    fun importContacts(context: Context) = work {
        contactImport.value = withContext(Dispatchers.IO) {
            val preview = linkedMapOf<String, Contact>()
            context.contentResolver.query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER), null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")?.use { cursor ->
                while (cursor.moveToNext() && preview.size < 5000) {
                    ensureActive()
                    val number = normalizePhone(cursor.getString(1) ?: "") ?: continue
                    preview.putIfAbsent(number, Contact(name = cursor.getString(0) ?: number, phone = number))
                }
            }
            preview.values.toList()
        }
        notice.value = "Choose contacts in the preview. Nothing has been imported yet."
    }
    fun updateChat(chat: Conversation) = work { graph.dao.save(chat) }
    fun deleteChat(chat: Conversation) = work { graph.dao.delete(chat) }
    fun newChat(onReady: (String) -> Unit) = work { val chat = Conversation(); graph.dao.save(chat); selectChat(chat.id); onReady(chat.id) }
    fun sendInNewChat(text: String = draft.value, navigate: (String) -> Unit) {
        if (busy.value || attaching.value || text.isBlank()) return
        newChat { id -> navigate("chat/$id"); send(text) }
    }
    fun send(text: String = draft.value) = startSend(text, false)
    private fun startSend(text: String, reuseUser: Boolean) {
        if (text.isBlank() || busy.value || attaching.value) return
        busy.value = true; streaming.value = ""; draft("")
        chatJob = work {
            var response: Message? = null
            try {
                var id = chatId.value
                if (id.isBlank() || id == "new") {
                    val created = Conversation(title = text.take(70))
                    graph.dao.save(created)
                    id = created.id
                    selectChat(id)
                }
                val storedHistory = graph.dao.context(id).asReversed().map { ModelMessage(it.role, it.content) }
                val history = if (reuseUser && storedHistory.lastOrNull()?.let { it.role == "user" && it.text == text } == true) storedHistory.dropLast(1) else storedHistory
                if (!reuseUser) graph.dao.save(Message(conversationId = id, role = "user", content = text))
                val chat = graph.dao.conversation(id)!!
                graph.dao.save(chat.copy(title = if (history.isEmpty()) text.take(70) else chat.title, updatedAt = System.currentTimeMillis()))
                response = Message(conversationId = id, role = "assistant", content = "", status = "pending")
                graph.dao.save(response)
                val attachment = saved.get<String>("attachmentId")?.takeIf { it.isNotBlank() }?.let { graph.attachments.load(it) }
                val answer = if (attachment == null) graph.commands.reply(text, history) { streaming.value = it }
                    else graph.attachments.analyze(attachment, text)
                graph.dao.save(response.copy(content = answer, status = "completed"))
                if (attachment != null) { graph.dao.record(ActivityEvent(title = "File analyzed", detail = attachment.name)); clearAttachment() }
                graph.dao.record(ActivityEvent(title = "MAX answered", category = "Messages"))
            } catch (e: CancellationException) {
                withContext(NonCancellable) { response?.let { graph.dao.save(it.copy(content = "Request stopped. Tap Retry.", status = "failed")) } }; throw e
            } catch (e: Exception) {
                val detail = (e as? ProviderFailure)?.message ?: "Request failed. Check your connection and try again."
                response?.let { graph.dao.save(it.copy(content = detail, status = "failed")) }
                graph.dao.record(ActivityEvent(title = "AI request needs attention", attention = true))
                providerStatus.value = "Needs attention"
                notice.value = detail
            } finally { busy.value = false; streaming.value = "" }
        }
    }
    fun cancelRequest() { chatJob?.cancel() }
    fun retry() {
        val latest = messages.value.firstOrNull() ?: return
        if (latest.role != "assistant" || latest.status != "failed") { message("Only the most recent failed request can be retried."); return }
        val user = messages.value.firstOrNull { it.role == "user" } ?: return
        if (IntentEngine.parse(user.content).intent != CommandIntent.CHAT) {
            message("Review Activity before repeating an action. To avoid duplicate actions, send a new explicit command if needed."); return
        }
        startSend(user.content, true)
    }
    fun saveTask(context: Context, title: String, minutes: Long?) = work {
        require(title.isNotBlank()) { "Enter a task title." }
        val task = Task(title = title, dueAt = minutes?.let { System.currentTimeMillis() + it * 60000 })
        graph.dao.save(task)
        if (minutes != null) {
            val request = OneTimeWorkRequestBuilder<ReminderWorker>().setInitialDelay(minutes, TimeUnit.MINUTES).setInputData(workDataOf("taskId" to task.id)).build()
            WorkManager.getInstance(context).enqueueUniqueWork(task.id, ExistingWorkPolicy.REPLACE, request)
        }
        graph.dao.record(ActivityEvent(title = "Task saved", category = "Tasks"))
    }
    fun updateTask(task: Task) = work {
        require(task.title.isNotBlank() && task.priority in listOf("LOW", "NORMAL", "HIGH")) { "Enter a task and valid priority." }
        graph.dao.save(task); graph.schedule.enqueue(task)
        graph.dao.record(ActivityEvent(title = "Task updated", category = "Tasks"))
    }
    fun toggleTask(context: Context, task: Task) = updateTask(task.copy(completed = !task.completed))
    fun deleteTask(context: Context, task: Task) = work { WorkManager.getInstance(context).cancelUniqueWork(task.id); graph.dao.delete(task) }
}
