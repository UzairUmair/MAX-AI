package ai.max.assistant.core

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import java.text.Normalizer

enum class CapabilityStatus { AVAILABLE, SETUP_REQUIRED, COMING_SOON, UNAVAILABLE_ON_ANDROID, REQUIRES_PC_CONNECTION }
data class Capability(val name: String, val group: String, val status: CapabilityStatus, val route: String)
class ToolRegistry {
    val tools = listOf(
        Capability("Contacts", "Communicate", CapabilityStatus.AVAILABLE, "contacts"),
        Capability("WhatsApp", "Communicate", CapabilityStatus.COMING_SOON, "whatsapp"),
        Capability("Calls", "Communicate", CapabilityStatus.AVAILABLE, "contacts"),
        Capability("Reminders", "Organize", CapabilityStatus.AVAILABLE, "tasks"),
        Capability("Tasks", "Organize", CapabilityStatus.AVAILABLE, "tasks"),
        Capability("Routines", "Organize", CapabilityStatus.AVAILABLE, "automations"),
        Capability("Memory", "Organize", CapabilityStatus.AVAILABLE, "memory"),
        Capability("Web Search", "Explore", CapabilityStatus.AVAILABLE, "search"),
        Capability("Research", "Explore", CapabilityStatus.SETUP_REQUIRED, "search"),
        Capability("Documents", "Explore", CapabilityStatus.AVAILABLE, "files"),
        Capability("Camera", "Create & Capture", CapabilityStatus.AVAILABLE, "camera"),
        Capability("Files", "Create & Capture", CapabilityStatus.AVAILABLE, "files"),
        Capability("Images", "Create & Capture", CapabilityStatus.SETUP_REQUIRED, "files"),
        Capability("Integrations", "Connect", CapabilityStatus.SETUP_REQUIRED, "settings"),
        Capability("Devices", "Connect", CapabilityStatus.AVAILABLE, "devices"),
        Capability("Services", "Connect", CapabilityStatus.SETUP_REQUIRED, "settings"),
        Capability("Windows PowerShell", "PC", CapabilityStatus.UNAVAILABLE_ON_ANDROID, "devices")
    )
}
enum class Relationship { MOTHER, FATHER, BROTHER, SISTER, FRIEND, COUSIN, WIFE, HUSBAND, COLLEAGUE, OTHER }
fun normalizePhone(raw: String): String? {
    var value = raw.trim().replace(Regex("[\\s().-]"), "")
    if (value.startsWith("00")) value = "+" + value.drop(2)
    if (Regex("03[0-9]{9}").matches(value)) value = "+92" + value.drop(1)
    return value.takeIf { Regex("\\+[1-9][0-9]{7,14}").matches(it) }
}
fun contactWords(raw: String) = Normalizer.normalize(raw, Normalizer.Form.NFKC).lowercase().replace(Regex("[^\\p{L}\\p{N} ]"), " ").trim().replace(Regex("\\s+"), " ")
enum class VoicePhase { DORMANT, WAKE_READY, WAKING, LISTENING, USER_SPEAKING, TRANSCRIBING, THINKING, EXECUTING, SPEAKING, RECOVERING, ERROR }
data class VoiceState(val phase: VoicePhase = VoicePhase.DORMANT, val transcript: String = "", val response: String = "", val detail: String = "Tap the microphone to begin", val alwaysReady: Boolean = false)
fun notificationTitle(state: VoiceState) = when (state.phase) {
    VoicePhase.WAKING, VoicePhase.LISTENING, VoicePhase.USER_SPEAKING, VoicePhase.TRANSCRIBING, VoicePhase.THINKING, VoicePhase.EXECUTING, VoicePhase.SPEAKING -> "MAX • ONLINE"
    else -> "MAX"
}
/** Silence deadline survives recognizer recovery and is never extended by VAD/noise. */
class IdleDeadline {
    private var deadline: Long? = null
    fun listening(now: Long, timeoutSeconds: Int = 18) { if (deadline == null) deadline = now + timeoutSeconds.coerceIn(15, 20) * 1000 }
    fun realTurn() { deadline = null }
    fun expired(now: Long) = deadline?.let { now >= it } ?: false
    fun clear() { deadline = null }
}
data class WakeEvent(val phrase: String, val confidence: Double)
fun validWake(phrase: String, confidence: Double, mediaPlaying: Boolean) = !mediaPlaying && contactWords(phrase) == "hey max" && confidence >= 0.88
interface WakeWordEngine : AutoCloseable {
    val wakeEvents: Flow<WakeEvent>
    val health: StateFlow<String>
    suspend fun start()
    fun processAudio(pcm: ShortArray, length: Int)
    fun stop()
}
interface MessagingProvider { val status: CapabilityStatus }
class WhatsAppPlaceholderProvider : MessagingProvider { override val status = CapabilityStatus.COMING_SOON }
data class ModelMessage(val role: String, val text: String)
interface ModelProvider { suspend fun respond(messages: List<ModelMessage>, system: String, onDelta: (String) -> Unit): String }
interface SttProvider { suspend fun transcribe(pcm: ByteArray): String }
interface SpeechProvider { suspend fun synthesize(text: String): ByteArray }
interface AppLauncher { fun dial(phone: String); fun message(phone: String); fun webSearch(query: String) }
