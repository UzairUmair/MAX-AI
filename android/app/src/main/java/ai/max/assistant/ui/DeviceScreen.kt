package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.core.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*

@Composable fun DeviceScreen(vm: MaxViewModel, platform: PlatformActions) {
    var detail by remember { mutableStateOf("Reading local device status…") }
    var revision by remember { mutableIntStateOf(0) }
    LaunchedEffect(revision) {
        detail = try { vm.graph.androidTools.execute(ParsedCommand(CommandIntent.DEVICE_STATUS, "device status")).summary }
        catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (_: Exception) { "Device status could not be read." }
    }
    PageList {
        item { PageHeading("Devices", "This Android device. No remote connection assumed.") }
        item { MaxCard { Text(detail); LineButton("Refresh local status", { revision++ }, icon = Icons.Outlined.Refresh) } }
        item { MaxCard {
            Text("Android controls", style = MaterialTheme.typography.titleLarge)
            FeatureRow("Permissions", "Review permissions in Android Settings", Icons.Outlined.Shield, platform.appSettings)
            FeatureRow("Audio output", "Managed by Android", Icons.Outlined.Headphones, platform.audioOutput)
            FeatureRow("Notifications", "Review MAX notification access", Icons.Outlined.Notifications, platform.notifications)
        } }
        item { EmptyCard("PC companion not connected", "Windows projects, VS Code, desktop screenshots and unrestricted PC control require a separately implemented companion. MAX does not report a fictional fleet connection.", Icons.Outlined.Computer) }
    }
}
