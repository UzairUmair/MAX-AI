package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.core.Attachment
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable fun FilesScreen(vm: MaxViewModel, platform: PlatformActions, go: (String) -> Unit) {
    val files by vm.storedAttachments.collectAsStateWithLifecycle()
    var deleting by remember { mutableStateOf<Attachment?>(null) }
    LaunchedEffect(Unit) { vm.refreshAttachments() }
    PageList {
        item { PageHeading("Files & images", "Private local copies. You choose what to analyze.") }
        item { MaxCard {
            Text("Selecting a file stores a copy locally. Sending it uploads its contents to Gemini. Removing it from a draft does not delete the stored copy; use Delete here. Provider retention policies apply.", color = MaxColors.secondary)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GoldButton("Choose file", platform.pickFile, Modifier.weight(1f), Icons.Outlined.FolderOpen)
                LineButton("Camera", platform.camera, Modifier.weight(1f), Icons.Outlined.CameraAlt)
            }
            Text("Text, Markdown, image, PDF, DOCX and ZIP listing · maximum 15 MiB. Image generation is not implemented.", style = MaterialTheme.typography.bodySmall)
        } }
        if (files.isEmpty()) item { EmptyCard("No stored files", "Choose a document or capture a photo to begin.", Icons.Outlined.Folder) }
        items(files, key = { it.id }) { file -> MaxCard {
            Text(file.name, style = MaterialTheme.typography.titleMedium)
            Text("${file.mime} · ${file.size / 1024} KiB", color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall)
            Row {
                TextButton(onClick = { if (vm.reuseAttachment(file)) go("chat/new") }) { Text("Prepare analysis") }
                TextButton(onClick = { deleting = file }) { Text("Delete", color = MaxColors.danger) }
            }
        } }
    }
    deleting?.let { file -> ConfirmDelete("Delete ${file.name}?", { deleting = null }) { vm.deleteAttachment(file) } }
}
