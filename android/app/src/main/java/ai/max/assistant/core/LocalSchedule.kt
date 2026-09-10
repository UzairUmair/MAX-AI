package ai.max.assistant.core

import ai.max.assistant.ReminderWorker
import ai.max.assistant.data.*
import android.content.Context
import androidx.work.*
import kotlinx.coroutines.flow.first
import java.time.*
import java.util.concurrent.TimeUnit

/** Future context only. Ambiguous dates return null rather than inventing an exact alarm. */
fun reminderTime(input: String, now: ZonedDateTime = ZonedDateTime.now()): ZonedDateTime? {
    val text = java.text.Normalizer.normalize(input, java.text.Normalizer.Form.NFKC).lowercase().trim()
    val relative = Regex("(\\d{1,4})\\s*(minute|min|minutes|منٹ|hour|hours|ghant|گھنٹ)").find(text)
    if (relative != null) {
        val amount = relative.groupValues[1].toLong()
        if (amount == 0L) return null
        return if (relative.groupValues[2].startsWith("hour") || relative.groupValues[2].startsWith("ghant") || relative.groupValues[2].startsWith("گھنٹ")) now.plusHours(amount) else now.plusMinutes(amount)
    }
    val clock = Regex("(?:at\\s+|رات\\s+|raat\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|baje|بجے)").find(text) ?: return null
    var hour = clock.groupValues[1].toInt()
    val minute = clock.groupValues[2].ifBlank { "0" }.toInt()
    if (hour !in 0..23 || minute !in 0..59) return null
    if (clock.groupValues[3] in setOf("am", "pm") && hour !in 1..12) return null
    if (clock.groupValues[3] == "pm" || text.contains("raat") || text.contains("رات")) { if (hour < 12) hour += 12 }
    else if (clock.groupValues[3] == "am" && hour == 12) hour = 0
    else if (clock.groupValues[3] in setOf("baje", "بجے") && hour in 1..12) return null
    var date = now.toLocalDate()
    if (Regex("tomorrow|\\bkal\\b|کل").containsMatchIn(text)) date = date.plusDays(1)
    if (Regex("parso|پرسوں").containsMatchIn(text)) date = date.plusDays(2)
    return date.atTime(hour, minute).atZone(now.zone).takeIf { it.isAfter(now) }
}
class LocalSchedule(private val context: Context, private val dao: MaxDao) {
    fun enqueue(task: Task) {
        val work = WorkManager.getInstance(context)
        if (task.completed || task.dueAt == null) { work.cancelUniqueWork(task.id); return }
        work.enqueueUniqueWork(task.id, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<ReminderWorker>()
            .setInputData(workDataOf("taskId" to task.id)).setInitialDelay((task.dueAt - System.currentTimeMillis()).coerceAtLeast(0), TimeUnit.MILLISECONDS).build())
    }
    suspend fun execute(command: ParsedCommand): ToolResult {
        if (command.intent == CommandIntent.AUTOMATION_CREATE) {
            val parts = Regex("(?i)^create automation ([^:]+):\\s*(.+)$").find(command.text)
                ?: return ToolResult(command.intent, false, "Use ‘create automation Name: notification text’, then review its schedule in Center → Routines. Supported actions are notifications, local device status and memory-review reminders.")
            val rule = Automation(name = parts.groupValues[1].trim().take(120), content = parts.groupValues[2].take(2000))
            dao.save(rule)
            return ToolResult(command.intent, true, "Routine saved disabled. Review its action and schedule in Center → Routines before enabling.", rule.id)
        }
        if (command.intent == CommandIntent.AUTOMATION_RUN) {
            val name = command.text.replace(Regex("(?i)^run automation\\s+"), "").trim()
            val matches = dao.automations().first().filter { it.name.equals(name, true) }
            if (matches.size != 1) return ToolResult(command.intent, false, "Use ‘run automation’ followed by its exact saved name.")
            ai.max.assistant.runAutomation(context, matches.single().id)
            return ToolResult(command.intent, true, "Routine queued. Its actual result will appear in Activity.", matches.single().id, "QUEUED")
        }
        if (command.intent == CommandIntent.UPDATE_TASK) {
            val title = command.text.replace(Regex("(?i)^(complete|finish) task\\s*"), "").trim()
            val matches = dao.tasks().first().filter { it.title.equals(title, true) }
            if (matches.size != 1) return ToolResult(command.intent, false, "Use ‘complete task’ followed by its exact title.")
            val changed = matches.single().copy(completed = true)
            dao.save(changed); enqueue(changed)
            return ToolResult(command.intent, true, "Task completed: ${changed.title}", changed.id)
        }
        val due = reminderTime(command.text)
        if (command.intent == CommandIntent.CREATE_REMINDER && due == null) return ToolResult(command.intent, false, "When should I remind you? Include a duration or an unambiguous time, such as ‘in 20 minutes’ or ‘tomorrow at 8 pm’.")
        val title = command.text.replace(Regex("(?i)^(create|add) (a )?task[: ]*|^remind me (to )?"), "").trim().take(500)
        if (title.isBlank()) return ToolResult(command.intent, false, "What should the task say?")
        val task = Task(title = title, dueAt = due?.toInstant()?.toEpochMilli())
        dao.save(task); enqueue(task)
        return ToolResult(command.intent, true, if (due == null) "Task saved: $title" else "Reminder saved for $due. Android may defer delivery to save battery; this is not an exact alarm.", task.id)
    }
}
