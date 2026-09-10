package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.core.Relationship
import ai.max.assistant.data.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.time.*
import java.time.format.DateTimeFormatter

fun dayGroup(time: Long): String {
    val day = Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault()).toLocalDate()
    val today = LocalDate.now()
    return when { day == today -> "Today"; day == today.minusDays(1) -> "Yesterday"; day > today.minusDays(7) -> "Previous 7 days"; else -> "Earlier" }
}
private fun timeLabel(time: Long) = Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("MMM d · h:mm a"))
@Composable fun SearchField(vm: MaxViewModel, label: String) { val q by vm.query.collectAsStateWithLifecycle(); OutlinedTextField(q, vm::search, Modifier.fillMaxWidth(), placeholder = { Text(label) }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, singleLine = true, shape = MaxShapes.control) }
@Composable fun EditTextDialog(title: String, initial: String = "", label: String = "Text", onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var text by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(onDismissRequest = onDismiss, title = { Text(title) }, text = { OutlinedTextField(text, { text = it }, label = { Text(label) }, maxLines = 6) }, confirmButton = { TextButton(onClick = { onSave(text); onDismiss() }, enabled = text.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}
@Composable fun ConfirmDelete(title: String, onDismiss: () -> Unit, onDelete: () -> Unit) {
    AlertDialog(onDismissRequest = onDismiss, title = { Text(title) }, text = { Text("This removes the selected data from this device. This action cannot be undone.") }, confirmButton = { TextButton(onClick = { onDelete(); onDismiss() }) { Text("Delete", color = MaxColors.danger) } }, dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } })
}
@Composable fun MemoryScreen(vm: MaxViewModel) {
    val memories by vm.memories.collectAsStateWithLifecycle(); val settings by vm.settings.collectAsStateWithLifecycle()
    var adding by remember { mutableStateOf(false) }; var editing by remember { mutableStateOf<Memory?>(null) }; var deleting by remember { mutableStateOf<Memory?>(null) }; var clear by remember { mutableStateOf(false) }; var educational by rememberSaveable { mutableStateOf(true) }
    PageList {
        item { PageHeading("Memory", "What matters to you, remembered by MAX."); Row(verticalAlignment = Alignment.CenterVertically) { Text("Memory is ${if (settings.memory) "on" else "off"}", Modifier.weight(1f), color = MaxColors.gold); Switch(settings.memory, { vm.preference("memory", it) }) } }
        if (educational) item { MaxCard(accent = true) { Row { Text("MAX REMEMBERS WHAT MATTERS", Modifier.weight(1f), color = MaxColors.gold, style = MaterialTheme.typography.labelLarge); IconButton(onClick = { educational = false }) { Icon(Icons.Outlined.Close, "Dismiss memory explanation") } }; Text("Save things that make your conversations more personal. You're in control — edit or delete anytime.", color = MaxColors.secondary) } }
        item { SearchField(vm, "Search memories…") }
        item { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { GoldButton("Add memory", { adding = true }, icon = Icons.Outlined.Add); TextButton(onClick = { clear = true }, enabled = memories.isNotEmpty()) { Text("Clear all") } } }
        if (memories.isEmpty()) item { EmptyCard("A fresh start", "Add a preference, a project detail, or something you'd like MAX to remember. Conversations are stored separately.", Icons.Outlined.Storage) }
        items(memories, key = { it.id }) { memory -> MaxCard {
            Icon(Icons.Outlined.Storage, null, tint = MaxColors.gold); Text(memory.content, style = MaterialTheme.typography.titleMedium)
            Text("${memory.category} · ${timeLabel(memory.updatedAt)}", color = MaxColors.gold, style = MaterialTheme.typography.labelSmall)
            Text(memory.reason, color = MaxColors.secondary)
            Row { TextButton(onClick = { vm.message(memory.reason + " Disable Memory to stop including saved memories in AI requests.") }, modifier = Modifier.weight(1f)) { Text("Why MAX remembers this") }; IconButton(onClick = { editing = memory }) { Icon(Icons.Outlined.Edit, "Edit memory", tint = MaxColors.gold) }; IconButton(onClick = { deleting = memory }) { Icon(Icons.Outlined.DeleteOutline, "Delete memory", tint = MaxColors.danger) } }
        } }
        if (memories.size >= 100) item { LineButton("Load more", vm::more) }
    }
    if (adding || editing != null) MemoryDialog(editing, { adding = false; editing = null }) { text, category -> vm.saveMemory(text, editing, category) }
    deleting?.let { item -> ConfirmDelete("Delete this memory?", { deleting = null }) { vm.deleteMemory(item) } }
    if (clear) ConfirmDelete("Clear all saved memories?", { clear = false }, vm::clearMemory)
}
@Composable fun ContactsScreen(vm: MaxViewModel, go: (String) -> Unit, platform: PlatformActions) {
    val contacts by vm.contacts.collectAsStateWithLifecycle()
    val importPreview by vm.contactImport.collectAsStateWithLifecycle()
    var adding by remember { mutableStateOf(false) }; var editing by remember { mutableStateOf<Contact?>(null) }; var deleting by remember { mutableStateOf<Contact?>(null) }
    PageList {
        item { PageHeading("Contacts", "Your people, always within reach.") { GoldButton("Add contact", { adding = true }, icon = Icons.Outlined.Add) } }
        item { MaxCard { FeatureRow("Import Android contacts", "Copy device contacts into your local MAX contact book.", Icons.Outlined.Android, platform.importContacts); LineButton("Import contacts", platform.importContacts) } }
        item { SearchField(vm, "Search name, alias or number…") }
        item { Text("MY CONTACTS · ${contacts.size}", style = MaterialTheme.typography.labelLarge, color = MaxColors.secondary) }
        if (contacts.isEmpty()) item { EmptyCard("Your people belong here", "Add someone or import contacts when you're ready.", Icons.Outlined.Contacts) }
        items(contacts, key = { it.id }) { contact -> MaxCard {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Surface(shape = MaxShapes.pill, color = MaxColors.glow) { Text(contact.name.split(" ").take(2).joinToString("") { it.take(1).uppercase() }, Modifier.padding(18.dp), color = MaxColors.gold, fontWeight = FontWeight.Bold) }
                Column(Modifier.weight(1f)) { Text(contact.name, style = MaterialTheme.typography.titleLarge); Text(contact.relationship.lowercase().replaceFirstChar { it.uppercase() }, color = MaxColors.secondary); Text(contact.phone, color = MaxColors.secondary) }
                var menu by remember { mutableStateOf(false) }
                Box { IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, "Contact options") }; DropdownMenu(menu, { menu = false }) { DropdownMenuItem(text = { Text("Edit") }, onClick = { menu = false; editing = contact }); DropdownMenuItem(text = { Text("Delete", color = MaxColors.danger) }, onClick = { menu = false; deleting = contact }) } }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { LineButton("Call", { platform.launcher.dial(contact.phone) }, Modifier.weight(1f), Icons.Outlined.Call); LineButton("Message", { platform.launcher.message(contact.phone) }, Modifier.weight(1f), Icons.AutoMirrored.Outlined.Chat) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { LineButton("WhatsApp", { go("whatsapp") }, Modifier.weight(1f)); LineButton("Ask MAX", { vm.draft("Help me draft a message to ${contact.name}."); go("chat/new") }, Modifier.weight(1f), Icons.Outlined.AutoAwesome) }
        } }
        if (contacts.size >= 100) item { LineButton("Load more", vm::more) }
    }
    if (adding || editing != null) ContactDialog(editing, { adding = false; editing = null }) { name, phone, relationship, aliases, notes -> vm.saveContact(name, phone, relationship, aliases, editing, notes) }
    deleting?.let { item -> ConfirmDelete("Delete ${item.name}?", { deleting = null }) { vm.deleteContact(item) } }
    importPreview?.let { preview -> ContactImportDialog(preview, vm::cancelImport) { vm.importSelected(it) } }
}
@Composable private fun ContactImportDialog(contacts: List<Contact>, dismiss: () -> Unit, import: (Set<String>) -> Unit) {
    var selected by remember { mutableStateOf(emptySet<String>()) }
    var search by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = dismiss, title = { Text("Choose contacts to import") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("${contacts.size} valid numbers · ${selected.size} selected. Existing MAX numbers are preserved. Preview is limited to 5,000 numbers.")
            OutlinedTextField(search, { search = it }, label = { Text("Find a contact") })
            LazyColumn(Modifier.heightIn(max = 350.dp)) {
                items(contacts.filter { it.name.contains(search, true) || it.phone.contains(search) }, key = { it.id }) { contact ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(contact.id in selected, { checked -> selected = if (checked) selected + contact.id else selected - contact.id })
                        Column { Text(contact.name); Text(contact.phone, style = MaterialTheme.typography.bodySmall) }
                    }
                }
            }
        }
    }, confirmButton = { TextButton(onClick = { import(selected) }, enabled = selected.isNotEmpty()) { Text("Import selected") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}
@Composable private fun ContactDialog(contact: Contact?, dismiss: () -> Unit, save: (String,String,String,String,String) -> Unit) {
    var notes by rememberSaveable { mutableStateOf(contact?.notes.orEmpty()) }
    var name by rememberSaveable { mutableStateOf(contact?.name ?: "") }; var phone by rememberSaveable { mutableStateOf(contact?.phone ?: "") }; var aliases by rememberSaveable { mutableStateOf(contact?.aliases ?: "") }; var relation by rememberSaveable { mutableStateOf(contact?.relationship ?: "OTHER") }; var menu by remember { mutableStateOf(false) }
    AlertDialog(onDismissRequest = dismiss, title = { Text(if (contact == null) "Add contact" else "Edit contact") }, text = { Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(name, { name = it }, label = { Text("Name") }); OutlinedTextField(phone, { phone = it }, label = { Text("Phone number") }); OutlinedTextField(aliases, { aliases = it }, label = { Text("Aliases") })
        OutlinedTextField(notes, { notes = it.take(4000) }, label = { Text("Notes") }, maxLines = 4)
        Box { LineButton("Relationship: ${relation.lowercase()}", { menu = true }); DropdownMenu(menu, { menu = false }) { Relationship.entries.forEach { r -> DropdownMenuItem(text = { Text(r.name.lowercase()) }, onClick = { relation = r.name; menu = false }) } } }
    } }, confirmButton = { TextButton(onClick = { save(name,phone,relation,aliases,notes); dismiss() }, enabled = name.isNotBlank() && phone.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}
@Composable private fun MemoryDialog(memory: Memory?, dismiss: () -> Unit, save: (String, String) -> Unit) {
    var text by rememberSaveable { mutableStateOf(memory?.content.orEmpty()) }
    var category by rememberSaveable { mutableStateOf(memory?.category ?: "FACT") }
    var menu by remember { mutableStateOf(false) }
    AlertDialog(onDismissRequest = dismiss, title = { Text(if (memory == null) "Add memory" else "Edit memory") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(text, { text = it.take(12000) }, label = { Text("Memory") }, maxLines = 6)
            Box { LineButton("Category: ${category.lowercase()}", { menu = true }); DropdownMenu(menu, { menu = false }) {
                listOf("FACT", "PREFERENCE", "PERSON", "PROJECT", "GOAL").forEach { value -> DropdownMenuItem(text = { Text(value.lowercase()) }, onClick = { category = value; menu = false }) }
            } }
        }
    }, confirmButton = { TextButton(onClick = { save(text, category); dismiss() }, enabled = text.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}
@Composable fun ChatsScreen(vm: MaxViewModel, go: (String) -> Unit) {
    val chats by vm.chats.collectAsStateWithLifecycle(); val archived by vm.archived.collectAsStateWithLifecycle()
    var renaming by remember { mutableStateOf<Conversation?>(null) }; var deleting by remember { mutableStateOf<Conversation?>(null) }
    PageList {
        item { PageHeading("Chats", "Conversations, ideas and everything in sync.") { GoldButton("New chat", { vm.newChat { go("chat/$it") } }, icon = Icons.Outlined.Add) } }
        item { SearchField(vm, "Search chats…"); Row(verticalAlignment = Alignment.CenterVertically) { Text("Show archived", Modifier.weight(1f)); Switch(archived, { vm.archived.value = it }) } }
        if (chats.isEmpty()) item { EmptyCard("Space for your next idea", "Start a conversation with MAX. Your history stays on this device.", Icons.AutoMirrored.Outlined.Chat) }
        chats.groupBy { if (it.pinned) "Pinned" else dayGroup(it.updatedAt) }.forEach { (group, items) ->
            item { Text("${group.uppercase()} (${items.size})", color = MaxColors.secondary, style = MaterialTheme.typography.labelLarge) }
            items(items, key = { it.id }) { chat -> MaxCard(accent = chat.pinned) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).clickable { go("chat/${chat.id}") }.padding(vertical = 8.dp)) { Text(chat.title, style = MaterialTheme.typography.titleMedium); Text(timeLabel(chat.updatedAt), color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall) }
                    if (chat.pinned) Icon(Icons.Outlined.PushPin, "Pinned", tint = MaxColors.gold)
                    var menu by remember { mutableStateOf(false) }
                    Box { IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, "Chat options") }; DropdownMenu(menu, { menu = false }) {
                        DropdownMenuItem(text = { Text("Rename") }, onClick = { renaming = chat; menu = false }); DropdownMenuItem(text = { Text(if (chat.pinned) "Unpin" else "Pin") }, onClick = { vm.updateChat(chat.copy(pinned = !chat.pinned)); menu = false }); DropdownMenuItem(text = { Text(if (chat.archived) "Unarchive" else "Archive") }, onClick = { vm.updateChat(chat.copy(archived = !chat.archived)); menu = false }); DropdownMenuItem(text = { Text("Delete", color = MaxColors.danger) }, onClick = { deleting = chat; menu = false })
                    } }
                }
            } }
        }
        if (chats.size >= 100) item { LineButton("Load more", vm::more) }
    }
    renaming?.let { chat -> EditTextDialog("Rename chat", chat.title, onDismiss = { renaming = null }, onSave = { vm.updateChat(chat.copy(title = it)) }) }
    deleting?.let { chat -> ConfirmDelete("Delete this conversation?", { deleting = null }) { vm.deleteChat(chat) } }
}
@Composable fun ChatScreen(vm: MaxViewModel, platform: PlatformActions) {
    val messages by vm.messages.collectAsStateWithLifecycle(); val streaming by vm.streaming.collectAsStateWithLifecycle()
    val clipboard = LocalClipboardManager.current
    val list = rememberLazyListState()
    LaunchedEffect(messages.size) { if (messages.isNotEmpty()) list.animateScrollToItem(0) }
    Column(Modifier.fillMaxSize().padding(horizontal = MaxSpacing.lg)) {
        LazyColumn(Modifier.weight(1f), state = list, reverseLayout = true, verticalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(vertical = 16.dp)) {
            if (messages.isEmpty()) item { EmptyCard("What are we working on?", "Ask a question or share an idea. Configure a provider in Settings to get started.", Icons.Outlined.AutoAwesome) }
            items(messages, key = { it.id }) { message ->
                Column(Modifier.fillMaxWidth(), horizontalAlignment = if (message.role == "user") Alignment.End else Alignment.Start) {
                    MaxCard(Modifier.fillMaxWidth(if (message.role == "user") .88f else 1f), accent = message.role == "user") {
                        Text(if (message.role == "user") "You" else "MAX", color = MaxColors.gold, fontWeight = FontWeight.Bold)
                        if (message.status == "pending") { if (streaming.isBlank()) MaxLoadingIndicator(); Text(streaming.ifBlank { "Thinking…" }) }
                        else Text(message.content, color = if (message.status == "failed") MaxColors.danger else MaxColors.text)
                        Text(timeLabel(message.timestamp), style = MaterialTheme.typography.labelSmall, color = MaxColors.secondary)
                        if (message.role == "assistant" && message.status != "pending") Row {
                            IconButton(onClick = { clipboard.setText(AnnotatedString(message.content)); vm.message("Copied") }) { Icon(Icons.Outlined.ContentCopy, "Copy response") }
                            if (message.status == "failed") TextButton(onClick = vm::retry) { Text("Retry") }
                        }
                    }
                }
            }
        }
        Composer(vm, platform, vm::send)
        Spacer(Modifier.height(12.dp))
    }
}
@Composable fun ActivityScreen(vm: MaxViewModel) {
    val events by vm.activity.collectAsStateWithLifecycle(); val selected by vm.filter.collectAsStateWithLifecycle()
    PageList {
        item { PageHeading("Activity", "Your actions, messages and system events.") }
        item { Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("All", "Messages", "Tasks", "MAX Actions", "Needs Attention").forEach { filter -> FilterChip(selected == filter, { vm.filter.value = filter }, label = { Text(filter) }) } } }
        if (events.isEmpty()) item { EmptyCard("All quiet for now", "Real activity appears here as you use MAX.", Icons.Outlined.BarChart) }
        events.groupBy { dayGroup(it.timestamp) }.forEach { (group, records) ->
            item { Text(group, style = MaterialTheme.typography.titleLarge) }
            items(records, key = { it.id }) { event -> MaxCard { Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Icon(if (event.attention) Icons.Outlined.ErrorOutline else Icons.Outlined.CheckCircleOutline, null, tint = if (event.attention) MaxColors.danger else MaxColors.gold); Column { Text(event.title, fontWeight = FontWeight.SemiBold); if (event.detail.isNotBlank()) Text(event.detail, color = MaxColors.secondary); Text(timeLabel(event.timestamp), style = MaterialTheme.typography.bodySmall, color = MaxColors.secondary) } } } }
        }
        if (events.size >= 100) item { LineButton("Load more", vm::more) }
    }
}
@Composable fun TasksScreen(vm: MaxViewModel, platform: PlatformActions) {
    val tasks by vm.tasks.collectAsStateWithLifecycle(); val context = LocalContext.current
    var adding by remember { mutableStateOf(false) }; var deleting by remember { mutableStateOf<Task?>(null) }; var editing by remember { mutableStateOf<Task?>(null) }
    PageList {
        item { PageHeading("Tasks & reminders", "Give your day a little direction.") { GoldButton("Add task", { adding = true }, icon = Icons.Outlined.Add) } }
        item { MaxCard { Text("Reminders may arrive later when Android saves battery. They are not exact alarms.", color = MaxColors.secondary); LineButton("Enable notifications", platform.notifications) } }
        if (tasks.isEmpty()) item { EmptyCard("A clear day ahead", "Add a task and optionally set a reminder.", Icons.Outlined.CheckBox) }
        items(tasks, key = { it.id }) { task -> MaxCard { Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(task.completed, { vm.toggleTask(context, task) }); Column(Modifier.weight(1f).clickable { editing = task }) { Text(task.title); Text("${task.priority.lowercase()} priority · tap to edit", color = MaxColors.gold, style = MaterialTheme.typography.labelSmall); task.dueAt?.let { Text(timeLabel(it), color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall) } }; IconButton(onClick = { deleting = task }) { Icon(Icons.Outlined.DeleteOutline, "Delete task") } } } }
    }
    if (adding) {
        var title by rememberSaveable { mutableStateOf("") }; var minutes by rememberSaveable { mutableStateOf("") }
        AlertDialog(onDismissRequest = { adding = false }, title = { Text("Add task") }, text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { OutlinedTextField(title, { title = it }, label = { Text("Task") }); OutlinedTextField(minutes, { minutes = it.filter(Char::isDigit).take(6) }, label = { Text("Remind in minutes (optional)") }) } }, confirmButton = { TextButton(onClick = { vm.saveTask(context, title, minutes.toLongOrNull()?.coerceAtLeast(1)); adding = false }, enabled = title.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(onClick = { adding = false }) { Text("Cancel") } })
    }
    deleting?.let { task -> ConfirmDelete("Delete this task?", { deleting = null }) { vm.deleteTask(context, task) } }
    editing?.let { task -> TaskEditDialog(task, { editing = null }, vm::updateTask) }
}
@Composable private fun TaskEditDialog(task: Task, dismiss: () -> Unit, save: (Task) -> Unit) {
    var title by rememberSaveable { mutableStateOf(task.title) }
    var priority by rememberSaveable { mutableStateOf(task.priority) }
    var minutes by rememberSaveable { mutableStateOf("") }
    var removeReminder by rememberSaveable { mutableStateOf(false) }
    AlertDialog(onDismissRequest = dismiss, title = { Text("Edit task") }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(title, { title = it.take(500) }, label = { Text("Task") })
            Row { listOf("LOW", "NORMAL", "HIGH").forEach { value -> FilterChip(priority == value, { priority = value }, label = { Text(value.lowercase()) }) } }
            Text(task.dueAt?.let { "Current reminder: ${timeLabel(it)}" } ?: "No reminder")
            OutlinedTextField(minutes, { minutes = it.filter(Char::isDigit).take(6) }, label = { Text("Replace: remind in minutes") }, enabled = !removeReminder)
            Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(removeReminder, { removeReminder = it }); Text("Remove reminder") }
        }
    }, confirmButton = { TextButton(onClick = {
        val due = if (removeReminder) null else minutes.toLongOrNull()?.coerceAtLeast(1)?.let { System.currentTimeMillis() + it * 60000 } ?: task.dueAt
        save(task.copy(title = title.trim(), priority = priority, dueAt = due)); dismiss()
    }, enabled = title.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}
