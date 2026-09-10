package ai.max.assistant.core

import android.app.Activity
import android.content.*
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.*
import android.provider.Settings
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import java.lang.ref.WeakReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** No arbitrary code, shell, accessibility interception or background activity bypass. */
class AndroidTools(private val context: Context) {
    private var activity = WeakReference<Activity>(null)
    fun attach(value: Activity) { activity = WeakReference(value) }
    fun detach(value: Activity) { if (activity.get() === value) activity.clear() }
    suspend fun launch(command: CommandIntent, intent: Intent, label: String): ToolResult = withContext(Dispatchers.Main.immediate) {
        val host = activity.get()
        if (host == null || host.isFinishing || (host as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true)
            return@withContext ToolResult(command, false, "Open MAX to continue this action. Android requires a visible, user-controlled launch.", status = "USER_ACTION_REQUIRED")
        try { host.startActivity(intent); ToolResult(command, true, "$label opened. Complete the action in that app.", status = "HANDED_OFF") }
        catch (_: ActivityNotFoundException) { ToolResult(command, false, "No installed app can handle this action.") }
        catch (_: SecurityException) { ToolResult(command, false, "Android did not allow this action.") }
    }
    suspend fun contact(contact: ai.max.assistant.data.Contact, sms: Boolean, body: String = ""): ToolResult {
        val intent = Intent(if (sms) Intent.ACTION_SENDTO else Intent.ACTION_DIAL, Uri.fromParts(if (sms) "smsto" else "tel", contact.phone, null))
        if (sms) intent.putExtra("sms_body", body)
        return launch(if (sms) CommandIntent.CONTACT_MESSAGE_NATIVE else CommandIntent.CONTACT_CALL, intent, if (sms) "Message composer for ${contact.name}" else "Dialer for ${contact.name}")
    }
    suspend fun execute(command: ParsedCommand): ToolResult {
        val kind = command.intent
        return when (kind) {
            CommandIntent.OPEN_URL -> {
                val uri = Uri.parse(command.argument)
                if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null) ToolResult(kind, false, "Use a valid HTTPS URL without credentials.")
                else launch(kind, Intent(Intent.ACTION_VIEW, uri), "Link")
            }
            CommandIntent.OPEN_APP -> {
                val query = contactWords(command.argument)
                if (query in setOf("settings", "android settings")) return launch(kind, Intent(Settings.ACTION_SETTINGS), "Android settings")
                val matches = withContext(Dispatchers.IO) {
                    context.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), PackageManager.MATCH_ALL)
                        .filter { contactWords(it.loadLabel(context.packageManager).toString()) == query }
                        .distinctBy { it.activityInfo.packageName }
                }
                if (matches.size != 1) ToolResult(kind, false, if (matches.isEmpty()) "No exact installed app match. Use its full app name." else "Several apps match. Open the app from your launcher.")
                else {
                    val info = matches.single().activityInfo
                    launch(kind, Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(ComponentName(info.packageName, info.name)), command.argument)
                }
            }
            CommandIntent.DEVICE_STATUS -> withContext(Dispatchers.IO) {
                val battery = context.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                val bytes = StatFs(context.filesDir.absolutePath).availableBytes
                ToolResult(kind, true, "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}\nBattery: ${if (battery in 0..100) "$battery%" else "unavailable"}\nApp storage available: ${bytes / (1024 * 1024)} MiB. No hardware identifiers collected.")
            }
            CommandIntent.SETTINGS_CHANGE -> {
                val value = contactWords(command.text)
                val action = when { value.contains("bluetooth") -> Settings.ACTION_BLUETOOTH_SETTINGS; value.contains("brightness") -> Settings.ACTION_DISPLAY_SETTINGS; else -> Settings.ACTION_WIFI_SETTINGS }
                launch(kind, Intent(action), "System settings")
            }
            CommandIntent.VOLUME_CHANGE -> withContext(Dispatchers.Main.immediate) {
                val text = contactWords(command.text)
                val down = Regex("down|lower|kam|کم").containsMatchIn(text)
                val up = Regex("up|higher|barhao|زیادہ").containsMatchIn(text)
                if (up == down) ToolResult(kind, false, "Volume up or down?") else {
                    val audio = context.getSystemService(AudioManager::class.java)
                    try { val before = audio.getStreamVolume(AudioManager.STREAM_MUSIC); audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, if (down) AudioManager.ADJUST_LOWER else AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
                        val after = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                        ToolResult(kind, after != before, if (after != before) "Media volume changed to $after." else "Volume did not change; it may be at its limit.")
                    } catch (_: SecurityException) { ToolResult(kind, false, "Android blocked volume adjustment.") }
                }
            }
            CommandIntent.MEDIA_PAUSE, CommandIntent.MEDIA_RESUME, CommandIntent.MEDIA_STOP -> withContext(Dispatchers.Main.immediate) {
                val key = when (kind) { CommandIntent.MEDIA_PAUSE -> android.view.KeyEvent.KEYCODE_MEDIA_PAUSE; CommandIntent.MEDIA_RESUME -> android.view.KeyEvent.KEYCODE_MEDIA_PLAY; else -> android.view.KeyEvent.KEYCODE_MEDIA_STOP }
                val audio = context.getSystemService(AudioManager::class.java)
                audio.dispatchMediaKeyEvent(android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN, key))
                audio.dispatchMediaKeyEvent(android.view.KeyEvent(android.view.KeyEvent.ACTION_UP, key))
                ToolResult(kind, true, "Media control requested. The active media app decides whether to handle it; playback state is not verified.", status = "REQUEST_DISPATCHED")
            }
            else -> ToolResult(kind, false, "${kind.name.replace('_', ' ')} is not connected yet. No action was performed.", status = "NOT_IMPLEMENTED")
        }
    }
}
