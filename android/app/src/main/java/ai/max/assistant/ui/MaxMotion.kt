package ai.max.assistant.ui

import ai.max.assistant.core.VoicePhase
import ai.max.assistant.core.VoiceState
import android.animation.ValueAnimator
import android.app.ActivityManager
import android.content.*
import android.database.ContentObserver
import android.os.*
import android.provider.Settings
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.*
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.isActive
import kotlin.math.*

object MaxMotion {
    const val fast = 140
    const val standard = 260
    const val slow = 480
    const val stateDuration = standard
    const val orbitIdle = 32f
    const val orbitListening = 14f
    const val orbitThinking = 7f
    const val breathing = 5f
    val springSoft get() = spring<Float>(dampingRatio = .88f, stiffness = 280f)
    val springResponsive get() = spring<Float>(dampingRatio = .85f, stiffness = 550f)
}
enum class MotionMode { FULL, BALANCED, REDUCED }
data class MotionPolicy(val mode: MotionMode, val visible: Boolean = true) {
    val continuous get() = visible && mode == MotionMode.FULL
    val duration get() = if (visible && mode != MotionMode.REDUCED) MaxMotion.standard else 0
}
fun motionPolicy(visible: Boolean, animatorsEnabled: Boolean, batterySaver: Boolean, lowRam: Boolean) =
    MotionPolicy(if (!animatorsEnabled) MotionMode.REDUCED else if (batterySaver || lowRam) MotionMode.BALANCED else MotionMode.FULL, visible)
val LocalMaxMotion = staticCompositionLocalOf { MotionPolicy(MotionMode.REDUCED) }

/** One observer per theme, no polling and no GPU activity while stopped. */
@Composable fun MaxMotionEnvironment(content: @Composable () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val preview = LocalInspectionMode.current
    var policy by remember { mutableStateOf(MotionPolicy(MotionMode.REDUCED)) }
    DisposableEffect(context, lifecycle, preview) {
        fun refresh() {
            policy = motionPolicy(lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED),
                !preview && ValueAnimator.areAnimatorsEnabled(),
                context.getSystemService(PowerManager::class.java).isPowerSaveMode,
                context.getSystemService(ActivityManager::class.java).isLowRamDevice)
        }
        val receiver = object : BroadcastReceiver() { override fun onReceive(c: Context?, i: Intent?) = refresh() }
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) { override fun onChange(selfChange: Boolean) = refresh() }
        val lifecycleObserver = LifecycleEventObserver { _, _ -> refresh() }
        ContextCompat.registerReceiver(context, receiver, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        context.contentResolver.registerContentObserver(Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false, observer)
        lifecycle.addObserver(lifecycleObserver)
        refresh()
        onDispose { context.unregisterReceiver(receiver); context.contentResolver.unregisterContentObserver(observer); lifecycle.removeObserver(lifecycleObserver) }
    }
    CompositionLocalProvider(LocalMaxMotion provides policy, content = content)
}

enum class OrbMode { IDLE, WAKE_READY, WAKE_DETECTED, LISTENING, USER_SPEAKING, TRANSCRIBING, THINKING, EXECUTING, SPEAKING, RECOVERING, SUCCESS, ERROR }
data class MaxOrbUiState(val mode: OrbMode = OrbMode.IDLE, val micLevel: Float = 0f, val outputLevel: Float = 0f, val providerHealthy: Boolean = true)
fun VoiceState.orbState() = MaxOrbUiState(when (phase) {
    VoicePhase.DORMANT -> OrbMode.IDLE
    VoicePhase.WAKING -> OrbMode.WAKE_DETECTED
    else -> OrbMode.valueOf(phase.name)
}, providerHealthy = phase != VoicePhase.ERROR)
fun orbPeriod(mode: OrbMode) = when (mode) {
    OrbMode.WAKE_READY -> 60f
    OrbMode.WAKE_DETECTED -> 5f
    OrbMode.THINKING, OrbMode.TRANSCRIBING -> MaxMotion.orbitThinking
    OrbMode.LISTENING, OrbMode.USER_SPEAKING, OrbMode.SPEAKING, OrbMode.EXECUTING -> MaxMotion.orbitListening
    else -> MaxMotion.orbitIdle
}
fun safeLevel(value: Float) = if (value.isFinite()) value.coerceIn(0f, 1f) else 0f

@Composable fun VoiceOrb(vm: ai.max.assistant.MaxViewModel, modifier: Modifier = Modifier, platform: ai.max.assistant.PlatformActions? = null) {
    val voice by vm.graph.voice.state.collectAsStateWithLifecycle()
    val levels by vm.graph.voice.levels.collectAsStateWithLifecycle()
    val inactive = voice.phase in setOf(VoicePhase.DORMANT, VoicePhase.ERROR)
    MaxOrb(voice.orbState().copy(micLevel = levels.first, outputLevel = levels.second), if (platform == null) modifier else modifier.clickable(role = Role.Button, onClickLabel = if (inactive) "Start live session" else "Stop live session") { if (inactive) platform.voice(false) else platform.stopVoice() })
}

/** Frame state is only read by the drawing phase. A single clock drives all nodes. */
@Composable fun MaxOrb(state: MaxOrbUiState = MaxOrbUiState(), modifier: Modifier = Modifier, frozenSeconds: Float? = null) {
    val policy = LocalMaxMotion.current
    val angle = remember { mutableFloatStateOf(0f) }
    val elapsed = remember { mutableFloatStateOf(0f) }
    val current by rememberUpdatedState(state)
    val speed = remember { mutableFloatStateOf(1f / orbPeriod(state.mode)) }
    val level = animateFloatAsState(safeLevel(if (state.mode == OrbMode.SPEAKING) state.outputLevel else state.micLevel), tween(policy.duration), label = "Smoothed audio energy")
    val accent = androidx.compose.animation.animateColorAsState(when {
        state.mode == OrbMode.ERROR || !state.providerHealthy -> MaxColors.danger
        state.mode == OrbMode.SUCCESS -> MaxColors.success
        else -> MaxColors.gold
    }, tween(policy.duration), label = "MAX state color")
    val burst = remember { Animatable(1f) }
    LaunchedEffect(state.mode, policy) {
        if (policy.visible && policy.mode != MotionMode.REDUCED && state.mode in setOf(OrbMode.WAKE_DETECTED, OrbMode.EXECUTING, OrbMode.SUCCESS, OrbMode.ERROR)) {
            burst.snapTo(0f); burst.animateTo(1f, tween(MaxMotion.slow))
        } else burst.snapTo(1f)
    }
    LaunchedEffect(policy.continuous, frozenSeconds) {
        if (!policy.continuous || frozenSeconds != null) return@LaunchedEffect
        var previous = 0L
        while (isActive) withInfiniteAnimationFrameNanos { now ->
            if (previous != 0L) {
                val dt = ((now - previous) / 1_000_000_000f).coerceAtMost(.05f)
                speed.floatValue += (1f / orbPeriod(current.mode) - speed.floatValue) * (dt * 4f).coerceAtMost(1f)
                angle.floatValue = (angle.floatValue + dt * speed.floatValue * 360f) % 7200f
                elapsed.floatValue = (elapsed.floatValue + dt) % 3600f
            }
            previous = now
        }
    }
    val description = "MAX ${state.mode.name.lowercase().replace('_', ' ')}"
    Box(modifier.aspectRatio(1f).semantics { contentDescription = description }.drawWithCache {
        val radius = size.minDimension * .235f
        val c = Offset(size.width / 2, size.height / 2)
        val core = Brush.radialGradient(listOf(Color(0xFFFFE7A0), MaxColors.gold, Color(0xFFD37B00), MaxColors.glow), c, radius)
        val halo = Brush.radialGradient(listOf(MaxColors.gold.copy(alpha = .17f), Color.Transparent), c, radius * 2.1f)
        val hex = Path().apply {
            repeat(6) { i -> val a = i * PI / 3 - PI / 2; val x = c.x + cos(a).toFloat() * radius * .34f; val y = c.y + sin(a).toFloat() * radius * .34f; if (i == 0) moveTo(x, y) else lineTo(x, y) }; close()
        }
        // Geometry and brushes are cached, not allocated in the frame loop.
        val ribbons = List(3) { layer -> Path().apply {
            repeat(121) { i ->
                val a = i * 2.0 * PI / 120
                val r = radius * (1.10f + layer * .045f + .035f * sin(a * (5 + layer)).toFloat())
                val x = c.x + cos(a).toFloat() * r
                val y = c.y + sin(a).toFloat() * r
                if (i == 0) moveTo(x, y) else lineTo(x, y)
            }
            close()
        } }
        val ribbonBrush = Brush.sweepGradient(listOf(Color.Transparent, MaxColors.bright.copy(alpha = .8f), MaxColors.gold.copy(alpha = .12f), Color.Transparent), c)
        onDrawBehind {
            val t = frozenSeconds ?: elapsed.floatValue
            val rotation = frozenSeconds?.let { it / orbPeriod(state.mode) * 360f } ?: angle.floatValue
            val breathing = if (policy.continuous || frozenSeconds != null) sin(t * 2 * PI / MaxMotion.breathing).toFloat() * .018f else 0f
            val color = accent.value
            val energy = if (state.mode in setOf(OrbMode.LISTENING, OrbMode.USER_SPEAKING, OrbMode.SPEAKING)) level.value else 0f
            drawCircle(halo, radius * 2.1f, c)
            maxOrbitalSystem(c, radius, rotation, color, policy.mode, false)
            scale(1f + breathing + energy * .045f, pivot = c) {
                drawCircle(core, radius, c)
                drawCircle(color, radius * 1.04f, c, style = Stroke(1.5.dp.toPx()))
                drawPath(hex, Color.White, style = Stroke(1.4.dp.toPx()))
                drawCircle(Color.White, radius * .115f, c)
            }
            maxOrbitalSystem(c, radius, rotation, color, policy.mode, true)
            repeat(if (policy.mode == MotionMode.FULL) 3 else 1) { layer ->
                rotate(rotation * (if (layer == 1) -.7f else .45f) + layer * 80f, c) {
                    drawPath(ribbons[layer], ribbonBrush, style = Stroke((.7f + layer * .15f).dp.toPx()))
                }
            }
            if (burst.value < 1f) drawCircle(color.copy(alpha = (1f - burst.value) * .65f), radius * (1.05f + burst.value * .9f), c, style = Stroke(2.dp.toPx()))
            if (state.mode in setOf(OrbMode.LISTENING, OrbMode.USER_SPEAKING, OrbMode.SPEAKING)) {
                maxWaveform(Offset(c.x, size.height * .96f), radius * 1.1f, radius * .16f, energy, color, state.mode == OrbMode.SPEAKING)
            }
        }
    })
}

private fun DrawScope.maxEnergyRing(c: Offset, radius: Float, rotation: Float, color: Color, index: Int) {
    drawCircle(color.copy(alpha = .16f), radius, c, style = Stroke(1.dp.toPx()))
    drawArc(color.copy(alpha = .48f), rotation + index * 70f, 64f, false,
        Offset(c.x - radius, c.y - radius), Size(radius * 2, radius * 2), style = Stroke(1.1.dp.toPx(), cap = StrokeCap.Round))
}
private fun DrawScope.maxOrbitalSystem(c: Offset, radius: Float, angle: Float, color: Color, mode: MotionMode, front: Boolean) {
    val layers = if (mode == MotionMode.FULL) 3 else 2
    repeat(layers) { layer ->
        val orbit = radius * (1.3f + layer * .3f)
        val rotation = angle * (if (layer == 1) -.65f else 1f + layer * .2f)
        if (!front) maxEnergyRing(c, orbit, rotation, color, layer)
        val count = if (mode == MotionMode.FULL) intArrayOf(2, 3, 1)[layer] else 1
        repeat(count) { i ->
            val a = (rotation + i * 360f / count + layer * 50) * PI / 180
            val depth = sin(a).toFloat()
            if ((depth >= 0) == front) {
                val point = Offset(c.x + cos(a).toFloat() * orbit, c.y + depth * orbit * .85f)
                val node = (2.1f + layer * .45f) * (1f + depth * .25f) * density
                drawCircle(color.copy(alpha = .07f + .07f * (depth + 1)), node * 2.3f, point)
                drawCircle(color.copy(alpha = .6f + depth * .3f), node, point)
            }
        }
    }
}
private fun DrawScope.maxWaveform(c: Offset, width: Float, height: Float, level: Float, color: Color, speaking: Boolean) {
    repeat(11) { i ->
        val envelope = 1f - abs(i - 5) / 6f
        val h = 1.5.dp.toPx() + height * level * envelope * (if (speaking || i % 2 == 0) 1f else .65f)
        val x = c.x + (i - 5) * width / 10
        drawLine(color, Offset(x, c.y - h / 2), Offset(x, c.y + h / 2), 3.dp.toPx(), StrokeCap.Round)
    }
}
@Composable fun MaxLoadingIndicator(modifier: Modifier = Modifier) = MaxOrb(MaxOrbUiState(OrbMode.THINKING), modifier.size(48.dp))
@Composable fun MaxAnimatedStatusDot(good: Boolean) {
    val color = androidx.compose.animation.animateColorAsState(if (good) MaxColors.success else MaxColors.gold, tween(LocalMaxMotion.current.duration), label = "Capability health")
    Canvas(Modifier.size(6.dp)) { drawCircle(color.value) }
}
@Composable fun Modifier.maxPress(source: MutableInteractionSource): Modifier {
    val pressed by source.collectIsPressedAsState()
    val policy = LocalMaxMotion.current
    val enabled = policy.visible && policy.mode != MotionMode.REDUCED
    val scale = animateFloatAsState(if (pressed && enabled) .975f else 1f, if (enabled) MaxMotion.springResponsive else snap(), label = "MAX press")
    return graphicsLayer { scaleX = scale.value; scaleY = scale.value }
}

/** Static, cached atmosphere: depth without an extra perpetual animation clock. */
fun Modifier.maxAtmosphere(): Modifier = drawWithCache {
    val light = Brush.radialGradient(listOf(MaxColors.gold.copy(alpha = .075f), Color.Transparent), Offset(size.width * .85f, size.height * .12f), size.maxDimension * .7f)
    val paths = List(5) { index -> Path().apply {
        moveTo(-size.width * .15f, size.height * (.48f + index * .04f))
        cubicTo(size.width * .38f, size.height * (.10f + index * .04f), size.width * .60f, size.height * (.98f + index * .025f), size.width * 1.15f, size.height * .58f)
    } }
    onDrawBehind {
        drawRect(light)
        paths.forEachIndexed { index, path -> drawPath(path, MaxColors.gold.copy(alpha = .025f + index * .005f), style = Stroke(.7.dp.toPx())) }
    }
}
@Preview @Composable private fun OrbIdlePreview() { MaxTheme { MaxOrb(frozenSeconds = 3f) } }
@Preview @Composable private fun OrbListeningPreview() { MaxTheme { MaxOrb(MaxOrbUiState(OrbMode.LISTENING, micLevel = .6f), frozenSeconds = 3f) } }
@Preview @Composable private fun OrbThinkingPreview() { MaxTheme { MaxOrb(MaxOrbUiState(OrbMode.THINKING), frozenSeconds = 3f) } }
@Preview @Composable private fun OrbSpeakingPreview() { MaxTheme { MaxOrb(MaxOrbUiState(OrbMode.SPEAKING, outputLevel = .5f), frozenSeconds = 3f) } }
@Preview @Composable private fun OrbErrorPreview() { MaxTheme { MaxOrb(MaxOrbUiState(OrbMode.ERROR), frozenSeconds = 3f) } }
