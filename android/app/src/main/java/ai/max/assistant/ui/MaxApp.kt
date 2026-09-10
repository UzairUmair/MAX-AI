package ai.max.assistant.ui

import ai.max.assistant.*
import ai.max.assistant.core.*
import ai.max.assistant.data.*
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.*
import kotlinx.coroutines.flow.StateFlow
import java.time.LocalTime

private data class Destination(val route: String, val title: String, val icon: ImageVector)
private val primary = listOf(Destination("home", "Home", Icons.Outlined.Home), Destination("chats", "Chats", Icons.AutoMirrored.Outlined.Chat), Destination("center", "Center", Icons.Outlined.GridView), Destination("activity", "Activity", Icons.Outlined.BarChart), Destination("settings", "Settings", Icons.Outlined.Settings))
@Composable fun MaxApp(vm: MaxViewModel, platform: PlatformActions, requestedRoute: StateFlow<String?>, consumeRoute: () -> Unit) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val current = entry?.destination?.route ?: "home"
    val external by requestedRoute.collectAsStateWithLifecycle()
    val notice by vm.notice.collectAsStateWithLifecycle()
    val settings by vm.settings.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val motion = LocalMaxMotion.current
    LaunchedEffect(external) { external?.let { nav.navigate(it) { launchSingleTop = true }; consumeRoute() } }
    LaunchedEffect(notice) { notice?.let { snackbar.showSnackbar(it); vm.notice.value = null } }
    LaunchedEffect(current) { vm.search("") }
    fun go(route: String) {
        when (route) {
            "images" -> nav.navigate("files") { launchSingleTop = true }
            "camera" -> platform.camera()
            else -> nav.navigate(route) { launchSingleTop = true }
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize().background(MaxColors.background)) {
        val wide = maxWidth >= 700.dp
        Row(Modifier.fillMaxSize()) {
            if (wide) NavigationRail(Modifier.fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Start + WindowInsetsSides.Top)), containerColor = MaxColors.background, header = { MaxLogo(); Spacer(Modifier.height(24.dp)) }) {
                primary.forEach { d -> NavigationRailItem(current == d.route, { nav.navigate(d.route) { popUpTo("home") { saveState = true }; restoreState = true; launchSingleTop = true } }, icon = { Icon(d.icon, d.title) }, label = { Text(d.title) }) }
            }
            Scaffold(Modifier.weight(1f), containerColor = MaxColors.background, snackbarHost = { SnackbarHost(snackbar) },
                bottomBar = { if (!wide && current != "voice") NavigationBar(modifier = Modifier.border(1.dp, MaxColors.outline.copy(alpha = .35f), androidx.compose.foundation.shape.RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)), containerColor = MaxColors.surface, tonalElevation = 0.dp) {
                    primary.forEach { d -> NavigationBarItem(selected = current == d.route, onClick = { nav.navigate(d.route) { popUpTo("home") { saveState = true }; restoreState = true; launchSingleTop = true } }, icon = { MaxDestinationIcon(d.icon, d.title, current == d.route) }, label = { Text(d.title) }, colors = NavigationBarItemDefaults.colors(selectedIconColor = MaxColors.gold, selectedTextColor = MaxColors.gold, indicatorColor = MaxColors.glow)) }
                } },
                topBar = { Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = MaxSpacing.lg, vertical = MaxSpacing.md), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(MaxSpacing.md)) {
                    if (primary.none { it.route == current }) IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back", tint = MaxColors.gold) } else MaxLogo()
                    Column(Modifier.weight(1f)) { Text("MAX AI", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold); Text("YOUR PERSONAL AI SYSTEM", style = MaterialTheme.typography.labelSmall, color = MaxColors.secondary) }
                    IconButton(onClick = { go("settings") }) { Icon(Icons.Outlined.PersonOutline, "Profile and settings", tint = MaxColors.gold) }
                } }
            ) { padding ->
                Box(Modifier.padding(padding).consumeWindowInsets(padding).imePadding().fillMaxSize().maxAtmosphere(), contentAlignment = Alignment.TopCenter) {
                    NavHost(navController = nav, startDestination = "home", modifier = Modifier.widthIn(max = 960.dp).fillMaxSize(),
                        enterTransition = { fadeIn(tween(motion.duration)) + slideInHorizontally(tween(motion.duration)) { if (motion.duration == 0) 0 else it / 18 } + scaleIn(tween(motion.duration), initialScale = if (motion.duration == 0) 1f else .985f) },
                        exitTransition = { fadeOut(tween(motion.duration)) },
                        popEnterTransition = { fadeIn(tween(motion.duration)) + slideInHorizontally(tween(motion.duration)) { if (motion.mode == MotionMode.REDUCED) 0 else -it / 24 } },
                        popExitTransition = { fadeOut(tween(motion.duration)) }) {
                        composable("home") { HomeScreen(vm, ::go, platform) }
                        composable("chats") { ChatsScreen(vm, ::go) }
                        composable("chat/{id}") { back -> val id = back.arguments?.getString("id") ?: "new"; LaunchedEffect(id) { vm.selectChat(id) }; ChatScreen(vm, platform) }
                        composable("center") { CenterScreen(vm.graph.tools, ::go) }
                        composable("memory") { MemoryScreen(vm) }
                        composable("contacts") { ContactsScreen(vm, ::go, platform) }
                        composable("activity") { ActivityScreen(vm) }
                        composable("settings") { SettingsScreen(vm, ::go, platform) }
                        composable("voice") { VoiceScreen(vm, ::go, platform) }
                        composable("whatsapp") { WhatsAppScreen(onAction = { vm.message("WhatsApp integration will be available in a future MAX Android update.") }, askMax = { vm.draft("What will MAX's WhatsApp integration support?"); go("chat/new") }) }
                        composable("tasks") { TasksScreen(vm, platform) }
                        composable("search") { SearchScreen(platform, vm, ::go) }
                        composable("automations") { AutomationScreen(vm) }
                        composable("files") { FilesScreen(vm, platform, ::go) }
                        composable("privacy") { PrivacyScreen() }
                        composable("devices") { DeviceScreen(vm, platform) }
                        composable("images") { FilesScreen(vm, platform, ::go) }
                    }
                }
            }
        }
    }
    if (!settings.onboarding) WelcomeDialog(vm, platform)
}
@Composable fun PageList(content: LazyListScope.() -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = MaxSpacing.lg, end = MaxSpacing.lg, top = MaxSpacing.md, bottom = MaxSpacing.xl), verticalArrangement = Arrangement.spacedBy(MaxSpacing.lg), content = content)
}
@Composable private fun HomeScreen(vm: MaxViewModel, go: (String) -> Unit, platform: PlatformActions) {
    val settings by vm.settings.collectAsStateWithLifecycle()
    val provider by vm.providerStatus.collectAsStateWithLifecycle()
    val online by vm.online.collectAsStateWithLifecycle()
    val hour = LocalTime.now().hour
    PageList {
        item {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                StatusChip(if (!online) "Offline • local tools available" else if (provider == "Verified for chat") "Chat provider verified" else "AI setup required", online && provider == "Verified for chat")
                VoiceOrb(vm, Modifier.widthIn(max = 280.dp).fillMaxWidth(), platform)
                Text("GOOD ${if (hour < 12) "MORNING" else if (hour < 17) "AFTERNOON" else "EVENING"}${if (settings.name.isBlank()) "" else ", ${settings.name.uppercase()}"}", color = MaxColors.gold, style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.height(12.dp))
                Text("How can I help?", style = MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center)
                Spacer(Modifier.height(8.dp))
                Text("Think, plan, create, automate — with MAX.\nYour ideas, higher intelligence.", color = MaxColors.secondary, textAlign = TextAlign.Center)
            }
        }
        item {
            AdaptivePairs(listOf(
                Triple("Plan my day", "Organize tasks and priorities", Icons.Outlined.CalendarMonth),
                Triple("Message someone", "Your contacts, within reach", Icons.AutoMirrored.Outlined.Chat),
                Triple("Analyze a file", "Bring a text document to MAX", Icons.Outlined.Description),
                Triple("Ask MAX anything", "Explore an idea together", Icons.Outlined.AutoAwesome)
            )) { index -> when (index) { 0 -> go("tasks"); 1 -> go("contacts"); 2 -> platform.pickFile(); else -> go("chat/new") } }
        }
        item { MaxCard { FeatureRow("A more capable you", "Starts with a simple question.", Icons.Outlined.Lightbulb, { go("chat/new") }) } }
        item { Composer(vm, platform, onSend = { vm.sendInNewChat(navigate = go) }) }
    }
}
@Composable fun AdaptivePairs(entries: List<Triple<String,String,ImageVector>>, onClick: (Int) -> Unit) {
    BoxWithConstraints {
        val columns = if (maxWidth >= 340.dp && LocalDensity.current.fontScale <= 1.3f) 2 else 1
        Column(verticalArrangement = Arrangement.spacedBy(MaxSpacing.md)) {
            entries.chunked(columns).forEachIndexed { row, cards -> Row(horizontalArrangement = Arrangement.spacedBy(MaxSpacing.md)) {
                cards.forEachIndexed { col, item ->
                    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    MaxCard(Modifier.weight(1f).maxPress(interaction).clickable(interactionSource = interaction, indication = LocalIndication.current) { onClick(row * columns + col) }) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(44.dp).background(MaxColors.gold.copy(alpha = .09f), MaxShapes.control), contentAlignment = Alignment.Center) { Icon(item.third, null, Modifier.size(26.dp), tint = MaxColors.gold) }
                        Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaxColors.gold.copy(alpha = .65f))
                    }
                    Text(item.first, fontWeight = FontWeight.SemiBold); Text(item.second, color = MaxColors.secondary, style = MaterialTheme.typography.bodySmall)
                } }
            } }
        }
    }
}
@Composable private fun MaxDestinationIcon(icon: ImageVector, title: String, selected: Boolean) {
    val policy = LocalMaxMotion.current
    val progress = animateFloatAsState(if (selected) 1f else 0f, if (policy.duration == 0) snap() else MaxMotion.springSoft, label = "Navigation focus")
    Icon(icon, title, Modifier.graphicsLayer {
        scaleX = 1f + progress.value * .12f
        scaleY = scaleX
        translationY = -2.dp.toPx() * progress.value
    })
}
@Composable private fun CenterScreen(registry: ToolRegistry, go: (String) -> Unit) {
    PageList {
        item { PageHeading("Command Center", "What would you like MAX to do?") }
        registry.tools.filter { it.group != "PC" }.groupBy { it.group }.forEach { (group, tools) -> item {
            MaxCard {
                Text(group, style = MaterialTheme.typography.titleLarge)
                CenterTiles(tools.filter { it.name != "Memory" }, go)
                tools.firstOrNull { it.name == "Memory" }?.let { tool -> FeatureRow("Memory", "Save and recall what matters", Icons.Outlined.Storage, { go(tool.route) }) }
            }
        } }
        item { MaxCard(accent = true) { Text("Need something else?", color = MaxColors.gold, fontWeight = FontWeight.SemiBold); Text("Just ask MAX in natural language.", color = MaxColors.secondary); GoldButton("Talk to MAX", { go("voice") }, icon = Icons.Outlined.Mic) } }
    }
}
@Composable private fun CenterTiles(tools: List<Capability>, go: (String) -> Unit) {
    BoxWithConstraints {
        val scale = LocalDensity.current.fontScale
        val columns = if (maxWidth >= 310.dp && scale <= 1.2f) 3 else if (maxWidth >= 240.dp && scale <= 1.5f) 2 else 1
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            tools.chunked(columns).forEach { row -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { tool -> Column(Modifier.weight(1f).heightIn(min = 124.dp).border(1.dp, MaxColors.outline.copy(alpha = .65f), MaxShapes.control).clickable { go(tool.route) }.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(featureIcon(tool.name), null, Modifier.size(26.dp), tint = MaxColors.gold)
                    Text(tool.name, style = MaterialTheme.typography.titleSmall)
                    Text(when (tool.status) { CapabilityStatus.AVAILABLE -> if (tool.name == "Calls") "Open dialer" else "Available"; CapabilityStatus.COMING_SOON -> "Coming soon"; CapabilityStatus.REQUIRES_PC_CONNECTION -> "PC required"; else -> "Setup required" }, color = if (tool.status == CapabilityStatus.AVAILABLE) MaxColors.success else MaxColors.gold, style = MaterialTheme.typography.labelSmall)
                } }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            } }
        }
    }
}
fun featureIcon(name: String): ImageVector = when (name) {
    "Contacts" -> Icons.Outlined.Contacts; "WhatsApp" -> Icons.AutoMirrored.Outlined.Chat; "Calls" -> Icons.Outlined.Call
    "Reminders" -> Icons.Outlined.Notifications; "Tasks" -> Icons.Outlined.CheckBox; "Routines" -> Icons.Outlined.Settings
    "Memory" -> Icons.Outlined.Storage; "Web Search" -> Icons.Outlined.Language; "Camera" -> Icons.Outlined.PhotoCamera
    "Files" -> Icons.Outlined.Folder; "Images" -> Icons.Outlined.Image; "Integrations" -> Icons.Outlined.Extension
    "Devices" -> Icons.Outlined.Devices; "Services" -> Icons.Outlined.Cloud; else -> Icons.Outlined.Description
}
@Composable private fun WelcomeDialog(vm: MaxViewModel, platform: PlatformActions) {
    var step by rememberSaveable { mutableIntStateOf(0) }
    AlertDialog(onDismissRequest = { vm.preference("onboarding", true) }, icon = { MaxLogo(60.dp) }, title = { Text(listOf("Welcome to MAX", "Make MAX your own", "Your voice, your choice")[step]) },
        text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(listOf("Your personal AI system. Keep memories, contacts and tasks on this device. WhatsApp is coming soon.", "Add a Gemini key in Settings to enable AI chat and active speech transcription. Local features work without a key.", "Tap the mic when you need MAX. You can optionally select MAX as Android assistant and enable Always Ready in Settings. These choices can be changed anytime.")[step])
            if (step == 1) LineButton("Add Gemini key", { platform.credential("gemini") })
            if (step == 2) { LineButton("Set default assistant", platform.assistantRole); LineButton("Enable notifications", platform.notifications) }
        } }, confirmButton = { TextButton(onClick = { if (step == 2) vm.preference("onboarding", true) else step++ }) { Text(if (step == 2) "Start using MAX" else "Continue") } }, dismissButton = { TextButton(onClick = { vm.preference("onboarding", true) }) { Text("Skip setup") } })
}
@Composable fun Composer(vm: MaxViewModel, platform: PlatformActions, onSend: () -> Unit) {
    val draft by vm.draft.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val attachment by vm.attachmentName.collectAsStateWithLifecycle()
    val attaching by vm.attaching.collectAsStateWithLifecycle()
    MaxCard {
        if (attaching) Text("Reading attachment locally…", color = MaxColors.gold)
        if (attachment.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically) { Text("$attachment · sends to Gemini", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall); IconButton(onClick = vm::clearAttachment, enabled = !busy) { Icon(Icons.Outlined.Close, "Remove attachment from draft") } }
        OutlinedTextField(draft, vm::draft, Modifier.fillMaxWidth(), placeholder = { Text("Message MAX…") }, minLines = 1, maxLines = 6, shape = MaxShapes.control)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = platform.pickFile) { Icon(Icons.Outlined.AttachFile, "Attach a file") }
            IconButton(onClick = platform.camera) { Icon(Icons.Outlined.PhotoCamera, "Take a photo") }
            IconButton(onClick = { platform.voice(false) }) { Icon(Icons.Outlined.Mic, "Start voice") }
            Spacer(Modifier.weight(1f))
            if (busy) LineButton("Stop", vm::cancelRequest, icon = Icons.Outlined.Stop) else GoldButton("Send", onSend, enabled = draft.isNotBlank() && !attaching, icon = Icons.AutoMirrored.Outlined.Send)
        }
    }
}
@Composable private fun SearchScreen(platform: PlatformActions, vm: MaxViewModel, go: (String) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    PageList { item { PageHeading("Web Search", "Public knowledge, no extra API key. Browser search is also available.") }; item { OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), label = { Text("Search the web") }) }
        item { GoldButton("Search with MAX", { vm.sendInNewChat("Search $query", go) }, enabled = query.isNotBlank(), icon = Icons.Outlined.Search) }
        item { LineButton("Summarize knowledge", { if (query.isNotBlank()) vm.sendInNewChat("Research $query", go) }) }
        item { LineButton("Open browser search", { platform.launcher.webSearch(query) }) }
    }
}
