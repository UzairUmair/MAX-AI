package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.data.Automation
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable fun AutomationScreen(vm: MaxViewModel) {
    val rules by vm.automations.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var editing by remember { mutableStateOf<Automation?>(null) }
    var deleting by remember { mutableStateOf<Automation?>(null) }
    PageList {
        item { PageHeading("Routines", "Local scheduled actions. Android may defer runs to save battery.") }
        item { GoldButton("Create routine", { editing = Automation(name = "") }, icon = Icons.Outlined.Add) }
        if (rules.isEmpty()) item { EmptyCard("No routines yet", "Create a notification, device-status check or memory-review reminder. Routines do not access the microphone or execute arbitrary code.", Icons.Outlined.Schedule) }
        items(rules, key = { it.id }) { rule -> MaxCard(Modifier.animateItem()) {
            Text(rule.name, style = MaterialTheme.typography.titleLarge)
            Text("${rule.action.replace('_', ' ')} · every ${rule.intervalMinutes} minutes")
            Text(rule.lastStatus, color = MaxColors.secondary)
            Row { Text("Enabled", Modifier.weight(1f)); Switch(rule.enabled, { vm.saveAutomation(context, rule.copy(enabled = it)) }) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LineButton("Run now", { runAutomation(context, rule.id); vm.message("Routine queued. Check Activity for its actual result.") })
                IconButton(onClick = { editing = rule }) { Icon(Icons.Outlined.Edit, "Edit routine") }
                IconButton(onClick = { deleting = rule }) { Icon(Icons.Outlined.DeleteOutline, "Delete routine") }
            }
        } }
    }
    editing?.let { rule ->
        var name by remember(rule.id) { mutableStateOf(rule.name) }
        var text by remember(rule.id) { mutableStateOf(rule.content) }
        var interval by remember(rule.id) { mutableStateOf(rule.intervalMinutes.toString()) }
        var action by remember(rule.id) { mutableStateOf(rule.action) }
        var menu by remember { mutableStateOf(false) }
        AlertDialog(onDismissRequest = { editing = null }, title = { Text("Routine") }, text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Name") })
                Box { LineButton(action.replace('_', ' '), { menu = true }); DropdownMenu(menu, { menu = false }) { automationActions.forEach { value -> DropdownMenuItem(text = { Text(value.replace('_', ' ')) }, onClick = { action = value; menu = false }) } } }
                OutlinedTextField(text, { text = it }, label = { Text("Notification text") })
                OutlinedTextField(interval, { interval = it }, label = { Text("Interval in minutes (15 minimum)") })
                Text("New routines are saved disabled. Enable after reviewing the action.")
            }
        }, confirmButton = { TextButton(onClick = { vm.saveAutomation(context, rule.copy(name = name, content = text, action = action, intervalMinutes = interval.toLongOrNull() ?: 0)); editing = null }, enabled = name.isNotBlank() && (interval.toLongOrNull() ?: 0) >= 15) { Text("Save") } }, dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } })
    }
    deleting?.let { rule -> ConfirmDelete("Delete ${rule.name}?", { deleting = null }) { vm.deleteAutomation(context, rule) } }
}
