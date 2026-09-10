package ai.max.assistant.assistant

import ai.max.assistant.*
import ai.max.assistant.core.*
import ai.max.assistant.data.Preferences
import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.*
import android.service.voice.*
import android.view.View
import android.widget.*
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

object AssistantNotifications {
    const val ID = 41
    fun channels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        listOf("assistant" to "MAX Assistant", "tasks" to "MAX Tasks", "reminders" to "MAX Reminders", "automations" to "MAX Automations", "alerts" to "MAX Alerts").forEach { (id, title) ->
            manager.createNotificationChannel(NotificationChannel(id, title, if (id == "assistant") NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT))
        }
    }
    fun open(context: Context, voice: Boolean = false): PendingIntent = PendingIntent.getActivity(context, if (voice) 1 else 0,
        Intent(context, MainActivity::class.java).putExtra("voice", voice).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    fun notification(context: Context, state: VoiceState): Notification {
        val stop = PendingIntent.getService(context, 2, Intent(context, AlwaysReadyService::class.java).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(context, "assistant").setSmallIcon(R.drawable.ic_max)
            .setContentTitle(notificationTitle(state)).setContentText(when (state.phase) { VoicePhase.WAKE_READY -> "Ready for Hey MAX"; VoicePhase.ERROR -> "Voice needs attention. Open MAX."; else -> state.phase.name.lowercase().replace('_', ' ') })
            .setContentIntent(open(context)).setOngoing(true).setOnlyAlertOnce(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(NotificationCompat.Builder(context, "assistant").setSmallIcon(R.drawable.ic_max).setContentTitle("MAX assistant").build())
            .addAction(0, "Open MAX", open(context)).addAction(0, "Stop", stop).build()
    }
}
class AlwaysReadyService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val graph get() = (application as MaxApplication).graph
    private var observing = false
    private var hasStarted = false
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP" || intent == null) { scope.launch { graph.preferences.set("alwaysReady", false); graph.voice.stop().join(); stopSelf() }; return START_NOT_STICKY }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { stopSelf(); return START_NOT_STICKY }
        AssistantNotifications.channels(this)
        try {
            val initial = AssistantNotifications.notification(this, VoiceState(phase = VoicePhase.RECOVERING))
            if (Build.VERSION.SDK_INT >= 30) startForeground(AssistantNotifications.ID, initial, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            else if (Build.VERSION.SDK_INT >= 29) startForeground(AssistantNotifications.ID, initial, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            else startForeground(AssistantNotifications.ID, initial)
            val ready = intent.getBooleanExtra("alwaysReady", false)
            hasStarted = false
            scope.launch {
                try {
                    graph.preferences.set("alwaysReady", ready)
                    graph.voice.start(ready, intent.getBooleanExtra("explicit", true)).join()
                    if (!observing) {
                        observing = true
                        scope.launch { graph.voice.state.collect { state ->
                            getSystemService(NotificationManager::class.java).notify(AssistantNotifications.ID, AssistantNotifications.notification(this@AlwaysReadyService, state))
                            if (state.phase != VoicePhase.DORMANT) hasStarted = true
                            if ((hasStarted && state.phase == VoicePhase.DORMANT) || state.phase == VoicePhase.ERROR) stopSelf()
                        } }
                    }
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (failure: Exception) { graph.voice.stop("Voice setup could not be saved. Open MAX and retry."); stopSelf() }
            }
        } catch (e: Exception) { graph.voice.stop("Android did not allow voice startup. Open MAX and try again."); stopSelf() }
        return START_NOT_STICKY
    }
    override fun onDestroy() { graph.voice.stop(preserveError = true); scope.cancel(); stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy() }
}
class MaxVoiceInteractionService : VoiceInteractionService() {
    private var scope: CoroutineScope? = null
    override fun onReady() {
        super.onReady()
        // Only bind to the heavy voice graph after a user has opted into Always Ready.
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate).also { owner -> owner.launch {
            Preferences(this@MaxVoiceInteractionService).settings.map { it.alwaysReady }.distinctUntilChanged().collectLatest { ready ->
                if (ready) {
                    val voice = (application as MaxApplication).graph.voice
                    voice.activations.collect { if (isActiveService(this@MaxVoiceInteractionService, ComponentName(this@MaxVoiceInteractionService, MaxVoiceInteractionService::class.java))) showSession(Bundle(), VoiceInteractionSession.SHOW_WITH_ASSIST) }
                }
            }
        } }
    }
    override fun onShutdown() { scope?.cancel(); scope = null; super.onShutdown() }
    override fun onDestroy() { scope?.cancel(); super.onDestroy() }
}
class MaxSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession = MaxAssistantSession(this)
}
class MaxAssistantSession(private val appContext: Context) : VoiceInteractionSession(appContext) {
    private var scope: CoroutineScope? = null
    private val graph get() = (appContext.applicationContext as MaxApplication).graph
    override fun onCreateContentView(): View {
        val pad = (20 * appContext.resources.displayMetrics.density).toInt()
        val layout = LinearLayout(appContext).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad, pad, pad); setBackgroundColor(Color.rgb(8,9,8)) }
        val title = TextView(appContext).apply { setText(ai.max.assistant.R.string.assistant_title); textSize = 20f; setTextColor(Color.rgb(255,195,67)) }
        val status = TextView(appContext).apply { textSize = 17f; setTextColor(Color.WHITE); setPadding(0,pad,0,pad) }
        layout.addView(title); layout.addView(status)
        layout.addView(Button(appContext).apply { setText(ai.max.assistant.R.string.open_voice_controls); setOnClickListener { startAssistantActivity(Intent(appContext, MainActivity::class.java).putExtra("voice", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } })
        layout.addView(Button(appContext).apply { setText(ai.max.assistant.R.string.end_voice_session); setOnClickListener { graph.voice.stop(); appContext.stopService(Intent(appContext, AlwaysReadyService::class.java)); hide() } })
        scope?.cancel()
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate).also { owner -> owner.launch { graph.voice.state.collect { status.text = appContext.getString(ai.max.assistant.R.string.assistant_transcript_status, it.detail, it.transcript, it.response) } } }
        return layout
    }
    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        if (graph.voice.state.value.phase in listOf(VoicePhase.DORMANT, VoicePhase.ERROR)) {
            if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                try { ContextCompat.startForegroundService(appContext, Intent(appContext, AlwaysReadyService::class.java).putExtra("explicit", true)) }
                catch (e: Exception) { graph.voice.stop("Open MAX to start voice") }
            }
        }
    }
    override fun onDestroy() { scope?.cancel(); super.onDestroy() }
}
/** No microphone/service launch at boot. User resumes through an activity PendingIntent. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val result = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                if (Preferences(context).settings.first().alwaysReady && (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)) {
                    AssistantNotifications.channels(context)
                    context.getSystemService(NotificationManager::class.java).notify(42, NotificationCompat.Builder(context, "alerts").setSmallIcon(R.drawable.ic_max).setContentTitle("Resume MAX when you're ready").setContentText("Open MAX to enable Always Ready after restart.").setContentIntent(AssistantNotifications.open(context)).setAutoCancel(true).build())
                }
            } finally { result.finish(); cancel() }
        }
    }
}
