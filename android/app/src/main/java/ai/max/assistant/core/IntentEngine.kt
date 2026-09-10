package ai.max.assistant.core

import ai.max.assistant.data.*
import java.time.*
import java.text.Normalizer

enum class CommandIntent {
    CHAT, WEB_SEARCH, RESEARCH, PLAY_SONG, PLAY_YOUTUBE_VIDEO, PLAY_CREATOR_LATEST_VIDEO,
    OPEN_APP, OPEN_URL, OPEN_FILE, ANALYZE_FILE, ANALYZE_IMAGE, CAMERA_CAPTURE,
    CONTACT_LOOKUP, CONTACT_CALL, CONTACT_MESSAGE_NATIVE, MEMORY_SAVE, MEMORY_QUERY, HISTORY_QUERY,
    CREATE_TASK, UPDATE_TASK, CREATE_REMINDER, AUTOMATION_CREATE, AUTOMATION_RUN, DEVICE_STATUS,
    SETTINGS_CHANGE, MEDIA_PLAY, MEDIA_PAUSE, MEDIA_RESUME, MEDIA_STOP, VOLUME_CHANGE,
    PC_COMMAND, WHATSAPP, TIME_QUERY
}
data class ParsedCommand(val intent: CommandIntent, val text: String, val argument: String = text)
data class ToolResult(val capability: CommandIntent, val success: Boolean, val summary: String, val target: String = "", val status: String = if (success) "COMPLETED" else "NEEDS_ATTENTION")

object IntentEngine {
    private fun String.has(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE).containsMatchIn(this)
    fun parse(raw: String): ParsedCommand {
        val input = raw.trim().take(24000)
        val text = contactWords(input)
        fun result(intent: CommandIntent, argument: String = input) = ParsedCommand(intent, input, argument)
        if (text.has("^(don t|do not|never|how to|how do|how can|how would|can you explain|explain|what happens|mat |نہ |مت )")) return result(CommandIntent.CHAT)
        // History gets first refusal: mentioning WhatsApp in a past discussion is not a dispatch request.
        if (text.has("\\b(history|discussed|discuss|talked|hamne|humne)\\b|کیا بات|گفتگو")) return result(CommandIntent.HISTORY_QUERY)
        if (text.has("whatsapp|واٹس ?ایپ")) return result(CommandIntent.WHATSAPP)
        if (text.has("vs code|vscode|powershell|windows project|pc project|desktop screenshot")) return result(CommandIntent.PC_COMMAND)
        val save = Regex("(?i)^(?:remember(?: that)?|save memory|yaad rakho|یاد رکھو)[: ,]*(.+)$").find(input)
        if (save != null) return result(CommandIntent.MEMORY_SAVE, save.groupValues[1])
        if (input.has("(?i)[, ]+(remember this|yaad rakhna|یاد رکھنا)[.!]?$")) return result(CommandIntent.MEMORY_SAVE, input.replace(Regex("(?i)[, ]+(remember this|yaad rakhna|یاد رکھنا)[.!]?$"), ""))
        if (text.has("memory|remember about me|mera naam|mere bhai.*naam|meri behen.*naam|یاد.*میرے|بھائی.*نام")) return result(CommandIntent.MEMORY_QUERY)
        if (text.has("\\b(call|dial|phone karo|phone lagao)\\b|کال|فون کرو")) return result(CommandIntent.CONTACT_CALL)
        if (text.has("\\b(message|sms)\\b.*\\b(to|ko|karo)\\b|پیغام.*بھیج")) return result(CommandIntent.CONTACT_MESSAGE_NATIVE)
        if (text.has("contact|phone number|فون نمبر")) return result(CommandIntent.CONTACT_LOOKUP)
        if (text.has("remind|reminder|yaad dilana|یاد دلانا")) return result(CommandIntent.CREATE_REMINDER)
        if (text.has("\\b(task|todo)\\b.*\\b(create|bana|add)\\b|^(create|add) (a )?task")) return result(CommandIntent.CREATE_TASK)
        if (text.has("\\b(task|todo)\\b.*\\b(complete|done|finish)\\b|^complete task")) return result(CommandIntent.UPDATE_TASK)
        if (text.has("automation|routine")) return result(if (text.has("run|chalao")) CommandIntent.AUTOMATION_RUN else CommandIntent.AUTOMATION_CREATE)
        if (text.has("\\b(volume|awaz)\\b|آواز.*(کم|زیادہ)")) return result(CommandIntent.VOLUME_CHANGE)
        if (text.has("^(pause|pause karo|روکو)$")) return result(CommandIntent.MEDIA_PAUSE)
        if (text.has("^(resume|resume karo|continue playback)$")) return result(CommandIntent.MEDIA_RESUME)
        if (text.has("^(stop music|stop playback|media stop)$")) return result(CommandIntent.MEDIA_STOP)
        if (text.has("battery|device status|storage space|android version|بیٹری")) return result(CommandIntent.DEVICE_STATUS)
        if (text.has("what time|time kya|date today|وقت کیا|تاریخ کیا")) return result(CommandIntent.TIME_QUERY)
        if (text.has("camera|take photo|تصویر لو")) return result(CommandIntent.CAMERA_CAPTURE)
        if (text.has("analy[sz]e image|describe image|تصویر.*بتاؤ")) return result(CommandIntent.ANALYZE_IMAGE)
        if (text.has("analy[sz]e file|analy[sz]e document|summarize pdf")) return result(CommandIntent.ANALYZE_FILE)
        if (text.has("open file|files kholo|document kholo")) return result(CommandIntent.OPEN_FILE)
        if (text.has("\\b(research|تحقیق)\\b")) return result(CommandIntent.RESEARCH)
        if (text.has("(latest|newest|تازہ).*(video|vlog|upload)|latest vlog|تازہ ویڈیو")) return result(CommandIntent.PLAY_CREATOR_LATEST_VIDEO)
        if (text.has("(play|chalao|kholo|چلاؤ).*(song|video)|(?:song|video|vlog).*(play|chalao|kholo|چلاؤ)")) return result(if (text.has("song")) CommandIntent.PLAY_SONG else CommandIntent.PLAY_YOUTUBE_VIDEO)
        if (text.has("search|latest news|weather|موسم|تلاش")) return result(CommandIntent.WEB_SEARCH)
        if (input.has("(?i)^open https://")) return result(CommandIntent.OPEN_URL, input.substringAfter(" "))
        if (text.has("wifi|wi fi|bluetooth|brightness")) return result(CommandIntent.SETTINGS_CHANGE)
        if (text.has("^open | kholo$| khol do$| کھولو$")) return result(CommandIntent.OPEN_APP, input.replace(Regex("(?i)^open | kholo$| khol do$| کھولو$"), "").trim())
        return result(CommandIntent.CHAT)
    }
}

object PersonalRecall {
    val relations = mapOf(
        "MOTHER" to listOf("mother", "mom", "mama", "ammi", "امی", "والدہ", "ماں"),
        "FATHER" to listOf("father", "dad", "papa", "abba", "abbu", "ابو", "والد"),
        "BROTHER" to listOf("brother", "bhai", "بھائی"), "SISTER" to listOf("sister", "behen", "behan", "baji", "بہن"),
        "WIFE" to listOf("wife", "biwi", "بیوی"), "HUSBAND" to listOf("husband", "shohar", "شوہر"),
        "FRIEND" to listOf("friend", "dost", "دوست"), "COUSIN" to listOf("cousin", "کزن"), "COLLEAGUE" to listOf("colleague")
    )
    fun includes(text: String, phrase: String) = (" ${contactWords(text)} ").contains(" ${contactWords(phrase)} ")
    fun concepts(text: String) = relations.filterValues { words -> words.any { includes(text, it) } }.keys
    fun contactScore(query: String, contact: Contact): Int {
        val aliases = listOf(contact.name) + contact.aliases.split(',', ';').filter(String::isNotBlank)
        if (aliases.any { includes(query, it) }) return 100 + aliases.filter { includes(query, it) }.maxOf { it.length }
        val first = contact.name.substringBefore(' ')
        if (first.length >= 3 && includes(query, first)) return 80
        return if (contact.relationship in concepts(query)) 20 else 0
    }
    private val stop = "what who is are the and about name naam mera meri mere kya hai hain ka ki ko mein main me you your my remember memory bank check karo mujhe batao".split(' ').toSet()
    fun memoryScore(query: String, memory: Memory): Int {
        val concepts = concepts(query)
        val matches = concepts.intersect(concepts(memory.content))
        if (concepts.isNotEmpty() && matches.isEmpty()) return 0
        val terms = contactWords(query).split(' ').filter { it.length > 2 && it !in stop }
        val lexical = terms.count { includes(memory.content, it) } * 5
        val broad = query.lowercase().contains("memory bank") || query.lowercase().contains("remember about me")
        return lexical + matches.size * 16 + if (broad) 1 else 0
    }
}

data class HistoryRange(val from: Long, val until: Long, val topic: String)
fun historyRange(input: String, now: ZonedDateTime = ZonedDateTime.now()): HistoryRange {
    val text = contactWords(input)
    val today = now.toLocalDate()
    var start = today.minusDays(30); var end = today.plusDays(1)
    when {
        Regex("last week|pichle hafte|پچھلے ہفتے").containsMatchIn(text) -> { start = today.minusDays(7); end = today }
        Regex("yesterday|\\bkal\\b|کل").containsMatchIn(text) -> { start = today.minusDays(1); end = today }
        Regex("parso|پرسوں").containsMatchIn(text) -> { start = today.minusDays(2); end = today.minusDays(1) }
        Regex("today|\\baaj\\b|آج").containsMatchIn(text) -> { start = today; end = today.plusDays(1) }
    }
    Regex("\\d{4}-\\d{2}-\\d{2}").find(input)?.value?.let { date -> runCatching { LocalDate.parse(date) }.getOrNull()?.let { start = it; end = it.plusDays(1) } }
    val topic = Regex("(?i)(?:about|regarding)\\s+(.+?)(?:\\?|$)|(.+?)\\s+ke bare mein").find(input)?.let { match ->
        match.groupValues.drop(1).firstOrNull(String::isNotBlank)?.replace(Regex("(?i)^(kal|hamne|humne|last week|yesterday)\\s+"), "")?.replace(Regex("(?i)^hamne\\s+"), "")
    }.orEmpty().trim().take(120)
    return HistoryRange(start.atStartOfDay(now.zone).toInstant().toEpochMilli(), end.atStartOfDay(now.zone).toInstant().toEpochMilli(), topic)
}
