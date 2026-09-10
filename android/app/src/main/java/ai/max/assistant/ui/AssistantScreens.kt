package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable fun SettingsScreen(vm: MaxViewModel, go: (String) -> Unit, platform: PlatformActions) {
    val settings by vm.settings.collectAsStateWithLifecycle(); val provider by vm.providerStatus.collectAsStateWithLifecycle(); val voice by vm.graph.voice.state.collectAsStateWithLifecycle()
    var edit by remember { mutableStateOf<String?>(null) }; var alwaysReadyConfirm by remember { mutableStateOf(false) }
    PageList {
        item { PageHeading("Settings", "Customize MAX to work the way you do.") }
        item { MaxCard { Text("General", style = MaterialTheme.typography.titleLarge); FeatureRow(settings.name.ifBlank { "Your name" }, "Personal greeting • stored on this device", Icons.Outlined.PersonOutline, { edit = "name" }); FeatureRow("Language", "English interface • multilingual AI conversations", Icons.Outlined.Language, { vm.message("AI supports multilingual conversation. Interface translation is planned.") }) } }
        item { MaxCard {
            Text("AI & Models", style = MaterialTheme.typography.titleLarge)
            var providerMenu by remember { mutableStateOf(false) }
            Box { FeatureRow("Model provider", "${settings.provider} • $provider", Icons.Outlined.Memory, { providerMenu = true })
                DropdownMenu(providerMenu, { providerMenu = false }) { ai.max.assistant.core.modelProviders.forEach { definition -> DropdownMenuItem(text = { Text(definition.title) }, onClick = { providerMenu = false; vm.selectProvider(definition.id) }) } }
            }
            FeatureRow("Provider API key", "Encrypted with Android Keystore", Icons.Outlined.Key, { platform.credential(settings.provider) })
            ProviderControls(vm, settings, { edit = "model" })
        } }
        item { MaxCard {
            Text("Voice & Speech", style = MaterialTheme.typography.titleLarge)
            var sttMenu by remember { mutableStateOf(false) }
            Box { FeatureRow("Active STT", if (settings.sttProvider == "scribe") "ElevenLabs Scribe realtime" else "Gemini audio transcription", Icons.Outlined.Mic, { sttMenu = true })
                DropdownMenu(sttMenu, { sttMenu = false }) { listOf("scribe" to "ElevenLabs Scribe · realtime", "gemini" to "Gemini · buffered compatibility").forEach { (id, name) -> DropdownMenuItem(text = { Text(name) }, onClick = { sttMenu = false; vm.preference("sttProvider", id) }) } }
            }
            Text("Only active sessions send audio to the selected provider. Local Hey MAX audio stays on this device. Provider retention policies apply.", style = MaterialTheme.typography.bodySmall, color = MaxColors.secondary)
            FeatureRow("Primary speech", "Google Gemini • ${settings.voice}", Icons.AutoMirrored.Outlined.VolumeUp, { edit = "voice" })
            FeatureRow("ElevenLabs fallback", if (settings.elevenVoice.isBlank()) "Not configured" else "Voice ID saved • used if primary fails", Icons.Outlined.RecordVoiceOver, { edit = "elevenVoice" })
            LineButton("ElevenLabs speech API key", { platform.credential("elevenlabs") })
            FeatureRow("ElevenLabs model", settings.elevenModel, Icons.Outlined.Tune, { edit = "elevenModel" })
            Row(verticalAlignment = Alignment.CenterVertically) { Text("Automatic speech fallback", Modifier.weight(1f)); Switch(settings.ttsFallback, { vm.preference("ttsFallback", it) }) }
            if (settings.provider != "gemini") LineButton("Google speech API key", { platform.credential("gemini") })
            SpeechControls(vm)
            Text("Speech speed · ${(settings.speechSpeed * 100).toInt()}%", color = MaxColors.secondary)
            Slider(settings.speechSpeed, { vm.speed(it) }, valueRange = .7f..1.3f)
            Row(verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text("Continuous conversation"); Text("18-second listening timeout", color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall) }; Switch(settings.continuous, { vm.preference("continuous", it) }) }
            FeatureRow("Audio output", "Managed by Android • open sound settings", Icons.Outlined.Headphones, platform.audioOutput)
        } }
        item { MaxCard {
            Text("Android voice assistant", style = MaterialTheme.typography.titleLarge)
            FeatureRow("Default assistant", if (platform.assistantSelected()) "MAX selected" else "MAX is not selected", Icons.Outlined.Assistant, platform.assistantRole)
            LineButton("Set MAX as default assistant", platform.assistantRole)
            Row(verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text("Always Ready · Hey MAX"); Text(if (voice.alwaysReady) voice.detail else "Off • microphone is not wake-listening", color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall) }; Switch(voice.alwaysReady, { if (it) alwaysReadyConfirm = true else platform.stopVoice() }) }
            Text("Software wake detection uses more battery than tap-to-talk. Wake detection pauses while Android reports media playback. After a restart, open MAX to resume.", color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall)
            if (settings.alwaysReady && !voice.alwaysReady) LineButton("Resume Always Ready", { alwaysReadyConfirm = true })
        } }
        item { MaxCard { Text("Memory", style = MaterialTheme.typography.titleLarge); FeatureRow("Saved memories", "Local storage • ${if (settings.memory) "personalization on" else "personalization off"}", Icons.Outlined.Storage, { go("memory") }); FeatureRow("Saved contacts", "Manage your MAX contact book", Icons.Outlined.Contacts, { go("contacts") }) } }
        item { MaxCard { Text("Integrations", style = MaterialTheme.typography.titleLarge)
            FeatureRow("WhatsApp", "Coming soon", Icons.AutoMirrored.Outlined.Chat, { go("whatsapp") }) } }
        item { MaxCard { Row(verticalAlignment = Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text("Click sounds"); Text("PC-style feedback · muted during voice", color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall) }; Switch(settings.clickSounds, { vm.preference("clickSounds", it) }) } } }
        item { MaxCard { Text("Notifications & permissions", style = MaterialTheme.typography.titleLarge); FeatureRow("System notifications", "Assistant status and reminders", Icons.Outlined.Notifications, platform.notifications); FeatureRow("App permissions", "Microphone, contacts and notification access", Icons.Outlined.Shield, platform.appSettings) } }
        item { MaxCard { FeatureRow("Privacy & security", "Understand how MAX handles your data", Icons.Outlined.Lock, { go("privacy") }); FeatureRow("About MAX", "Native Android · ${BuildConfig.VERSION_NAME}", Icons.Outlined.Info, { vm.message("MAX Android ${BuildConfig.VERSION_NAME}. Local-first Kotlin application. This is a development build, with device validation still required.") }); if (BuildConfig.DEBUG) Text("Diagnostic state: ${voice.phase} • No transcript logging", style = MaterialTheme.typography.bodySmall, color = MaxColors.secondary) } }
    }
    edit?.let { key -> EditTextDialog("Edit ${when(key) { "elevenVoice" -> "ElevenLabs voice ID"; else -> key }}", when(key) { "name" -> settings.name; "model" -> settings.model; "voice" -> settings.voice; "elevenModel" -> settings.elevenModel; else -> settings.elevenVoice }, onDismiss = { edit = null }, onSave = { vm.preference(key, it) }) }
    if (alwaysReadyConfirm) AlertDialog(onDismissRequest = { alwaysReadyConfirm = false }, title = { Text("Enable Always Ready?") }, text = { Text("MAX will use the microphone in a visible foreground service to recognize Hey MAX locally. This uses battery. Active speech is sent to your selected speech provider only after activation. Wake accuracy varies by device and surrounding audio. Stop anytime in MAX or its notification.") }, confirmButton = { TextButton(onClick = { alwaysReadyConfirm = false; platform.voice(true) }) { Text("Enable") } }, dismissButton = { TextButton(onClick = { alwaysReadyConfirm = false }) { Text("Cancel") } })
}
@Composable fun VoiceScreen(vm: MaxViewModel, go: (String) -> Unit, platform: PlatformActions) {
    val state by vm.graph.voice.state.collectAsStateWithLifecycle()
    val animated = state.phase in listOf(VoicePhase.LISTENING, VoicePhase.USER_SPEAKING, VoicePhase.THINKING, VoicePhase.SPEAKING)
    PageList {
        item { Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text("ALWAYS HELPFUL · BUILT FOR YOU", color = MaxColors.secondary, style = MaterialTheme.typography.labelSmall)
            VoiceOrb(vm, Modifier.widthIn(max = 220.dp).fillMaxWidth(), platform)
            Text(state.phase.name.lowercase().replace('_',' ').replaceFirstChar { it.uppercase() }, color = if (state.phase == VoicePhase.ERROR) MaxColors.danger else MaxColors.gold, style = MaterialTheme.typography.headlineLarge)
            Spacer(Modifier.height(12.dp)); Text(state.detail, textAlign = TextAlign.Center, color = MaxColors.secondary)
        } }
        item { Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) { listOf(VoicePhase.LISTENING, VoicePhase.THINKING, VoicePhase.SPEAKING).forEach { phase -> StatusChip(phase.name.lowercase().replaceFirstChar { it.uppercase() }, state.phase == phase) } } }
        if (state.transcript.isNotBlank()) item { MaxCard { Text("You", color = MaxColors.gold, fontWeight = FontWeight.Bold); Text(state.transcript) } }
        if (state.response.isNotBlank()) item { MaxCard { Text("MAX", color = MaxColors.gold, fontWeight = FontWeight.Bold); Text(state.response) } }
        item { MaxCard {
            if (state.phase in listOf(VoicePhase.DORMANT, VoicePhase.ERROR)) GoldButton("Start listening", { platform.voice(false) }, Modifier.fillMaxWidth(), Icons.Outlined.Mic)
            LineButton("Mute", platform.stopVoice, Modifier.fillMaxWidth(), Icons.Outlined.MicOff)
            LineButton("Keyboard", { platform.stopVoice(); go("chat/new") }, Modifier.fillMaxWidth(), Icons.Outlined.Keyboard)
            Button(onClick = platform.stopVoice, Modifier.fillMaxWidth().heightIn(min = 48.dp), colors = ButtonDefaults.buttonColors(containerColor = MaxColors.danger, contentColor = MaxColors.background)) { Icon(Icons.Outlined.CallEnd, null); Spacer(Modifier.width(10.dp)); Text("End session") }
            LineButton("Audio output", platform.audioOutput, Modifier.fillMaxWidth())
            LineButton("More", { go("settings") }, Modifier.fillMaxWidth(), Icons.Outlined.MoreHoriz)
        } }
        item { Text("IDEAS  ›  ACTIONS  ›  A BRIGHTER YOU", Modifier.fillMaxWidth(), textAlign = TextAlign.Center, color = MaxColors.gold, style = MaterialTheme.typography.labelSmall) }
    }
}
data class WhatsAppPreviewData(val name: String, val original: String, val summary: String, val reply: String)
@Composable fun WhatsAppScreen(onAction: () -> Unit, askMax: () -> Unit, preview: WhatsAppPreviewData? = null) {
    PageList {
        item { PageHeading("WhatsApp", "Stay connected. More is coming to MAX.") }
        item { MaxCard(accent = true) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) { Icon(Icons.AutoMirrored.Outlined.Chat, null, Modifier.size(42.dp), tint = MaxColors.gold); Column { Text("WhatsApp integration", style = MaterialTheme.typography.titleLarge); StatusChip(if (preview == null) "Coming soon" else "UI preview") } }
            Text("Android provider not configured. Messaging and calling are not available in this version.", color = MaxColors.secondary)
            LineButton("Open WhatsApp", onAction, icon = Icons.AutoMirrored.Outlined.OpenInNew)
            HorizontalDivider(color = MaxColors.divider)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(20.dp)) { listOf("Messages", "Auto summary", "Smart replies", "Call alerts").forEach { Column { Text(it); Text("Coming soon", style = MaterialTheme.typography.bodySmall, color = MaxColors.gold) } } }
        } }
        item { Text("Recent conversations", style = MaterialTheme.typography.titleLarge) }
        item { MaxCard {
            Text(preview?.name ?: "Your conversations will appear here", style = MaterialTheme.typography.titleLarge)
            Text(if (preview == null) "No WhatsApp conversations are connected." else "Sample conversation • preview only", color = MaxColors.secondary)
            MaxCard { Text("Original message", color = MaxColors.secondary); Text(preview?.original ?: "Waiting for a future Android provider") }
            MaxCard(accent = true) { Text("MAX Summary", color = MaxColors.gold, fontWeight = FontWeight.Bold); Text(preview?.summary ?: "Summaries will be available once integration is implemented.", color = MaxColors.secondary) }
            MaxCard { Text("Suggested reply", color = MaxColors.gold); Text(preview?.reply ?: "Reply suggestions are not available yet.", color = MaxColors.secondary); LineButton("Edit reply", onAction, icon = Icons.Outlined.Edit) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { GoldButton("Reply", onAction, Modifier.weight(1f), Icons.AutoMirrored.Outlined.Send); LineButton("Ask MAX", askMax, Modifier.weight(1f), Icons.Outlined.AutoAwesome) }
        } }
        item { MaxCard { FeatureRow("Connection health", "Not configured • no provider installed", Icons.Outlined.Shield, onAction); LineButton("Re-check", onAction, icon = Icons.Outlined.Refresh) } }
    }
}
@Composable fun PrivacyScreen() {
    PageList {
        item { PageHeading("Privacy & security", "Your assistant. Your controls.") }
        item { MaxCard { Text("Microphone & Hey MAX", style = MaterialTheme.typography.titleLarge); Text("The microphone runs only during an explicitly started voice session or optional Always Ready service. In wake-ready mode, Vosk processes audio locally. Only an accepted Hey MAX phrase or tapping the microphone activates cloud transcription. Android's microphone indicator and foreground notification stay visible.") } }
        item { MaxCard { Text("AI providers", style = MaterialTheme.typography.titleLarge); Text("Active audio is sent to the selected speech provider: Gemini or ElevenLabs Scribe. Chat text, recent context and relevant enabled memories are sent to your selected chat provider. Speech output uses Google, with ElevenLabs fallback only when enabled and configured. Sending a file or image uploads its contents to Gemini for analysis. Knowledge lookup uses Wikipedia's public API and may send retrieved snippets to your chat provider. Video requests open YouTube search; no YouTube API key is used. Provider privacy policies apply. API keys are encrypted with Android Keystore.") } }
        item { MaxCard { Text("Local data", style = MaterialTheme.typography.titleLarge); Text("Contacts, conversations, memories, tasks and activity are stored in MAX's private Room database. Settings use DataStore. Automatic backup is disabled. The database relies on Android app storage protection; it does not add separate database encryption. Nothing is synchronized with MAX PC. Deleting a conversation also deletes its messages.") } }
        item { MaxCard { Text("You stay in control", style = MaterialTheme.typography.titleLarge); Text("Stop Always Ready from Settings or the notification. Mute and End session release the microphone. After reboot, MAX offers a manual resume notice instead of starting microphone capture. Change the default assistant or revoke permissions through Android Settings. No WhatsApp provider or WhatsApp credentials are included.") } }
    }
}
@Preview(showBackground = true, widthDp = 412, heightDp = 915)
@Composable private fun WhatsAppDesignPreview() { MaxTheme { WhatsAppScreen({}, {}, WhatsAppPreviewData("Subhan Bhai", "Ap kab tak aoge?", "Subhan is asking when you'll arrive.", "I'll be there in 20 minutes.")) } }
@Preview(showBackground = true, widthDp = 412, heightDp = 600)
@Composable private fun DesignSystemPreview() { MaxTheme { Column(Modifier.background(MaxColors.background).padding(20.dp)) { MaxOrb(modifier = Modifier.size(280.dp)); MaxCard { Text("How can I help?", style = MaterialTheme.typography.headlineLarge); StatusChip("Coming soon"); GoldButton("Talk to MAX", {}, icon = Icons.Outlined.Mic) } } } }
