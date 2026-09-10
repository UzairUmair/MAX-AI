package ai.max.assistant.ui

import ai.max.assistant.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable fun SpeechControls(vm: MaxViewModel) {
    val models by vm.speechModels.collectAsStateWithLifecycle()
    val voices by vm.elevenVoices.collectAsStateWithLifecycle()
    val next by vm.voiceNextPage.collectAsStateWithLifecycle()
    val result by vm.speechTestResult.collectAsStateWithLifecycle()
    val stt by vm.graph.scribe.health.collectAsStateWithLifecycle()
    val tts by vm.graph.speech.health.collectAsStateWithLifecycle()
    var pickingModel by remember { mutableStateOf(false) }
    var pickingVoice by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    DisposableEffect(Unit) { onDispose { vm.cancelSpeechTest() } }
    LineButton("Refresh ElevenLabs models", vm::refreshSpeechModels)
    TextButton(onClick = { pickingModel = true }, enabled = models.isNotEmpty()) { Text("Choose fallback model") }
    LineButton("Browse ElevenLabs voices", { pickingVoice = true; vm.refreshVoices() })
    LineButton("Test STT · no microphone", vm::testStt)
    LineButton("Test Google voice", { vm.testSpeech("google") })
    LineButton("Test ElevenLabs voice", { vm.testSpeech("elevenlabs") })
    TextButton(onClick = vm::cancelSpeechTest) { Text("Cancel speech test") }
    if (result.startsWith("Testing")) LinearProgressIndicator(Modifier.fillMaxWidth(), color = MaxColors.gold)
    else if (result != "NOT TESTED" && result != "Test cancelled") CompactTestResult(result.contains("PASS") || result.contains("completed"))
    if (BuildConfig.DEBUG) {
        val simulate by vm.googleFailureSimulation.collectAsStateWithLifecycle()
        Row { Checkbox(simulate, vm::simulateGoogleFailure); Text("Debug: simulate Google TTS failure · turn off after test") }
    }
    if (pickingModel) ModelPicker(models, { pickingModel = false }) { vm.preference("elevenModel", it) }
    if (pickingVoice) AlertDialog(onDismissRequest = { pickingVoice = false }, title = { Text("ElevenLabs voices") }, text = {
        Column {
            OutlinedTextField(query, { query = it }, label = { Text("Search voices") })
            TextButton(onClick = { vm.refreshVoices(query) }) { Text("Search") }
            LazyColumn(Modifier.heightIn(max = 300.dp)) { items(voices, key = { it.id }) { voice -> TextButton(onClick = { vm.preference("elevenVoice", voice.id); pickingVoice = false }) { Text("${voice.name} · ${voice.category}") } } }
            if (next != null) TextButton(onClick = { vm.refreshVoices(more = true) }) { Text("Load more voices") }
            Text("Restricted accounts can still enter a permitted voice ID manually.", style = MaterialTheme.typography.bodySmall)
        }
    }, confirmButton = { TextButton(onClick = { pickingVoice = false }) { Text("Close") } })
}
