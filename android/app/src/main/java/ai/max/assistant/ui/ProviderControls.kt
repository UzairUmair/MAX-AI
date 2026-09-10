package ai.max.assistant.ui

import ai.max.assistant.MaxViewModel
import ai.max.assistant.core.ModelDescriptor
import ai.max.assistant.data.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable fun ProviderControls(vm: MaxViewModel, settings: Settings, manual: () -> Unit) {
    val models by vm.discoveredModels.collectAsStateWithLifecycle()
    val testing by vm.providerTesting.collectAsStateWithLifecycle()
    val passed by vm.qualificationPassed.collectAsStateWithLifecycle()
    var choosing by remember { mutableStateOf(false) }
    DisposableEffect(Unit) { onDispose { vm.cancelProviderTest() } }
    Text("Model: ${settings.model.ifBlank { "Choose after refreshing models" }}")
    Row {
        TextButton(onClick = { choosing = true }, enabled = models.isNotEmpty() && !testing) { Text("Choose model") }
        TextButton(onClick = manual, enabled = !testing) { Text("Manual ID") }
    }
    if (settings.provider in setOf("gemini", "groq")) {
        LineButton("Refresh models", vm::refreshModels)
    }
    LineButton("Test connection", vm::testProvider)
    if (testing) { LinearProgressIndicator(Modifier.fillMaxWidth(), color = MaxColors.gold); TextButton(onClick = vm::cancelProviderTest) { Text("Cancel") } }
    else passed?.let { CompactTestResult(it) }
    if (choosing) ModelPicker(models, { choosing = false }) { vm.preference("model", it) }
}
@Composable fun CompactTestResult(passed: Boolean) {
    val color = if (passed) MaxColors.success else MaxColors.danger
    Text(if (passed) "PASS" else "FAIL", Modifier.fillMaxWidth().background(color.copy(alpha = .09f), MaxShapes.control).border(1.dp, color.copy(alpha = .5f), MaxShapes.control).padding(12.dp), color = color, style = MaterialTheme.typography.labelLarge)
}
@Composable fun ModelPicker(models: List<ModelDescriptor>, dismiss: () -> Unit, select: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = dismiss, title = { Text("Discovered models") }, text = {
        Column {
            OutlinedTextField(query, { query = it }, label = { Text("Search models") })
            LazyColumn(Modifier.heightIn(max = 360.dp)) { items(models.filter { it.id.contains(query, true) || it.name.contains(query, true) }, key = { it.id }) { model ->
                TextButton(onClick = { select(model.id); dismiss() }) { Column { Text(model.name); Text(model.id, style = MaterialTheme.typography.labelSmall) } }
            } }
        }
    }, confirmButton = { TextButton(onClick = dismiss) { Text("Close") } })
}
