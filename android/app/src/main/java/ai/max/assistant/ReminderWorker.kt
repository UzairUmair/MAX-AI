package ai.max.assistant

import ai.max.assistant.assistant.AssistantNotifications
import ai.max.assistant.data.ActivityEvent
import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.*

class ReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val graph = (applicationContext as MaxApplication).graph
        val task = graph.dao.task(inputData.getString("taskId") ?: return Result.failure()) ?: return Result.success()
        if (task.completed) return Result.success()
        val allowed = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        graph.dao.record(ActivityEvent(title = "Reminder due", detail = task.title, category = "Tasks", attention = !allowed))
        if (allowed) {
            AssistantNotifications.channels(applicationContext)
            applicationContext.getSystemService(NotificationManager::class.java).notify(task.id.hashCode(), NotificationCompat.Builder(applicationContext, "reminders").setSmallIcon(R.drawable.ic_max).setContentTitle("MAX • Reminder due").setContentText("Open MAX to view your task.").setContentIntent(AssistantNotifications.open(applicationContext)).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build())
        }
        return Result.success()
    }
}
