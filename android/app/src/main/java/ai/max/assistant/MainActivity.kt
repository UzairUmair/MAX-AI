package ai.max.assistant

import ai.max.assistant.assistant.*
import ai.max.assistant.core.AppLauncher
import ai.max.assistant.ui.*
import android.Manifest
import android.app.*
import android.app.role.RoleManager
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.*
import android.provider.Settings
import android.text.InputType
import android.widget.EditText
import androidx.activity.*
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.*
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File

data class PlatformActions(
    val voice: (Boolean) -> Unit, val stopVoice: () -> Unit, val importContacts: () -> Unit,
    val pickFile: () -> Unit, val camera: () -> Unit, val assistantRole: () -> Unit,
    val assistantSelected: () -> Boolean, val credential: (String) -> Unit,
    val launcher: AppLauncher, val notifications: () -> Unit, val appSettings: () -> Unit,
    val audioOutput: () -> Unit
)
class MainActivity : ComponentActivity() {
    private var clicks: ClickSound? = null
    private var tapX = 0f
    private var tapY = 0f
    private var tapCandidate = false
    private var clickSoundsEnabled = true
    private val graph get() = (application as MaxApplication).graph
    private val model by viewModels<MaxViewModel> { viewModelFactory { initializer { MaxViewModel(graph, createSavedStateHandle()) } } }
    private var pendingAlwaysReady = false
    private val requestedRoute = MutableStateFlow<String?>(null)
    private var cameraUri: Uri? = null
    private val microphonePermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted -> if (granted) launchVoice(pendingAlwaysReady) else model.message("Microphone access was declined. Text chat remains available.") }
    private val contactPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) model.importContacts(this) else model.message("Contacts access was declined. You can add contacts manually.") }
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { if (!it) model.message("Notifications are disabled. You can still view activity inside MAX.") }
    private val filePicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) { model.attach(this, uri); requestedRoute.value = "chat/new" }
    }
    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        if (success) cameraUri?.let { model.attach(this, it); requestedRoute.value = "chat/new" }
    }
    private val roleRequest = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { model.message(if (isAssistant()) "MAX is selected as your Android assistant." else "Assistant selection was not changed.") }
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        clicks = ClickSound(this)
        lifecycleScope.launch { withContext(Dispatchers.IO) { runCatching { clicks?.prepare() } } }
        lifecycleScope.launch { graph.preferences.settings.collect { clickSoundsEnabled = it.clickSounds } }
        graph.androidTools.attach(this)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        cameraUri = savedInstanceState?.getString("cameraUri")?.let(Uri::parse)
        handleIntent(intent)
        setContent { MaxTheme { MaxApp(model, actions(), requestedRoute) { requestedRoute.value = null } } }
    }
    override fun onSaveInstanceState(outState: Bundle) { cameraUri?.let { outState.putString("cameraUri", it.toString()) }; super.onSaveInstanceState(outState) }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); handleIntent(intent) }
    override fun onDestroy() { clicks?.close(); clicks = null; graph.androidTools.detach(this); super.onDestroy() }
    override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean {
        when (event.actionMasked) {
            android.view.MotionEvent.ACTION_DOWN -> { tapX = event.x; tapY = event.y; tapCandidate = true }
            android.view.MotionEvent.ACTION_MOVE -> if (kotlin.math.hypot(event.x - tapX, event.y - tapY) > android.view.ViewConfiguration.get(this).scaledTouchSlop) tapCandidate = false
            android.view.MotionEvent.ACTION_CANCEL, android.view.MotionEvent.ACTION_POINTER_DOWN -> tapCandidate = false
        }
        val handled = super.dispatchTouchEvent(event)
        if (event.actionMasked == android.view.MotionEvent.ACTION_UP) {
            // Never feed UI tones into an active speech/wake microphone.
            if (handled && tapCandidate && clickSoundsEnabled && graph.voice.state.value.phase in setOf(ai.max.assistant.core.VoicePhase.DORMANT, ai.max.assistant.core.VoicePhase.ERROR)) clicks?.click()
            tapCandidate = false
        }
        return handled
    }
    private fun handleIntent(intent: Intent) {
        if (intent.getBooleanExtra("voice", false)) requestedRoute.value = "voice"
        if (intent.action == Intent.ACTION_SEND) {
            model.draft(intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty().take(24000))
            @Suppress("DEPRECATION")
            val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            if (uri?.scheme == "content") model.attach(this, uri)
            requestedRoute.value = "chat/new"
        }
    }
    private fun actions() = PlatformActions(
        voice = { ready -> pendingAlwaysReady = ready; if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) launchVoice(ready) else microphonePermission.launch(Manifest.permission.RECORD_AUDIO) },
        stopVoice = { model.preference("alwaysReady", false); graph.voice.stop(); stopService(Intent(this, AlwaysReadyService::class.java)) },
        importContacts = { if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) model.importContacts(this) else contactPermission.launch(Manifest.permission.READ_CONTACTS) },
        pickFile = { filePicker.launch(arrayOf("text/*", "application/pdf", "image/*", "application/zip", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")) },
        camera = { val directory = File(cacheDir, "capture").apply { mkdirs() }; cameraUri = FileProvider.getUriForFile(this, "$packageName.files", File(directory, "latest.jpg")); try { takePicture.launch(cameraUri!!) } catch (e: ActivityNotFoundException) { model.message("No camera app is available.") } },
        assistantRole = { if (Build.VERSION.SDK_INT >= 29) { val manager = getSystemService(RoleManager::class.java); if (manager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) roleRequest.launch(manager.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT)) else safeStart(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)) } else safeStart(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)) },
        assistantSelected = ::isAssistant, credential = ::showCredential,
        launcher = object : AppLauncher {
            override fun dial(phone: String) = safeStart(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phone, null)))
            override fun message(phone: String) = safeStart(Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", phone, null)))
            override fun webSearch(query: String) = safeStart(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=${Uri.encode(query)}")))
        },
        notifications = { if (Build.VERSION.SDK_INT >= 33) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS) else model.message("Notification permission is available on this Android version. Manage it in App settings.") },
        appSettings = { safeStart(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) },
        audioOutput = { safeStart(Intent(Settings.ACTION_SOUND_SETTINGS)) }
    )
    private fun launchVoice(ready: Boolean) {
        try { ContextCompat.startForegroundService(this, Intent(this, AlwaysReadyService::class.java).putExtra("alwaysReady", ready).putExtra("explicit", !ready)); requestedRoute.value = "voice" }
        catch (e: Exception) { model.message("Android could not start the microphone service. Keep MAX visible and try again.") }
    }
    private fun isAssistant(): Boolean = if (Build.VERSION.SDK_INT >= 29) getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_ASSISTANT) else android.service.voice.VoiceInteractionService.isActiveService(this, ComponentName(this, MaxVoiceInteractionService::class.java))
    private fun safeStart(intent: Intent) { try { startActivity(intent) } catch (e: ActivityNotFoundException) { model.message("No app on this device can handle that action.") } catch (e: SecurityException) { model.message("Android did not allow this action.") } }
    /** Secret input stays out of Compose, SavedStateHandle, and saved instance state. */
    private fun showCredential(provider: String) {
        val input = EditText(this).apply { inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; hint = "Paste $provider API key"; isSaveEnabled = false; importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS }
        AlertDialog.Builder(this).setTitle("Secure $provider credential").setMessage("Stored encrypted using Android Keystore. Leave empty to remove.").setView(input)
            .setPositiveButton("Save") { _, _ -> model.saveKey(provider, input.text.toString().trim()); input.text.clear() }
            .setNegativeButton("Cancel") { _, _ -> input.text.clear() }.create().also { dialog -> dialog.setOnDismissListener { input.text.clear() }; dialog.window?.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE); dialog.show() }
    }
}
private fun java.io.Reader.readTextCapped(limit: Int): String { val chars = CharArray(limit); var count = 0; while (count < limit) { val read = read(chars, count, limit - count); if (read < 0) break; count += read }; return String(chars, 0, count) }
