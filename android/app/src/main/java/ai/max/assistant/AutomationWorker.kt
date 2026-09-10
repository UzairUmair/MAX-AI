package ai.max.assistant

import ai.max.assistant.assistant.AssistantNotifications
import ai.max.assistant.core.*
import ai.max.assistant.data.*
import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import java.util.concurrent.TimeUnit

val automationActions = listOf("NOTIFY", "DEVICE_STATUS", "MEMORY_REVIEW")
fun scheduleAutomation(context: Context, rule: Automation) {
    val work = WorkManager.getInstance(context)
    if (!rule.enabled) { work.cancelUniqueWork("routine-${rule.id}"); return }
    require(rule.action in automationActions && rule.intervalMinutes >= 15)
    work.enqueueUniquePeriodicWork("routine-${rule.id}", ExistingPeriodicWorkPolicy.UPDATE,
        PeriodicWorkRequestBuilder<AutomationWorker>(rule.intervalMinutes, TimeUnit.MINUTES)
            .setInitialDelay(rule.intervalMinutes, TimeUnit.MINUTES).setInputData(workDataOf("automationId" to rule.id)).build())
}
fun runAutomation(context: Context, id: String) {
    WorkManager.getInstance(context).enqueueUniqueWork("manual-routine-$id", ExistingWorkPolicy.KEEP,
        OneTimeWorkRequestBuilder<AutomationWorker>().setInputData(workDataOf("automationId" to id, "manual" to true)).build())
}
class AutomationWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val graph = (applicationContext as MaxApplication).graph
        val rule = graph.dao.automation(inputData.getString("automationId") ?: return Result.failure()) ?: return Result.success()
        if (!rule.enabled && !inputData.getBoolean("manual", false)) return Result.success()
        if (rule.action !in automationActions) { graph.dao.automationResult(rule.id, System.currentTimeMillis(), "Unsupported action"); return Result.failure() }
        val detail = when (rule.action) {
            "NOTIFY" -> rule.content.ifBlank { rule.name }
            "DEVICE_STATUS" -> graph.androidTools.execute(ParsedCommand(CommandIntent.DEVICE_STATUS, "Device status")).summary
            else -> "Review your locally saved memories in Memory Bank. No cloud request was made."
        }
        val notifications = applicationContext.getSystemService(NotificationManager::class.java)
        AssistantNotifications.channels(applicationContext)
        val allowed = notifications.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
        val status = if (allowed) "Completed" else "Completed · notifications disabled"
        graph.dao.record(ActivityEvent(title = "Routine: ${rule.name}", detail = detail, category = "Automations", attention = !allowed))
        graph.dao.automationResult(rule.id, System.currentTimeMillis(), status)
        if (allowed) notifications.notify(rule.id.hashCode(), NotificationCompat.Builder(applicationContext, "automations").setSmallIcon(R.drawable.ic_max)
            .setContentTitle("MAX • Routine completed").setContentText("Open Activity to view the result.")
            .setContentIntent(AssistantNotifications.open(applicationContext)).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build())
        return Result.success()
    }
}
