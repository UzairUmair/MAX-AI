package ai.max.assistant.ui

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlin.math.*

object MaxColors {
    val background = Color(0xFF080908); val surface = Color(0xFF11120F); val elevated = Color(0xFF1B1A14)
    val gold = Color(0xFFFFC343); val bright = Color(0xFFFFD875); val text = Color(0xFFF4F4F2)
    val secondary = Color(0xFFA4A5A7); val success = Color(0xFF00C994); val danger = Color(0xFFFF6267)
    val outline = Color(0xFF554322); val divider = Color(0xFF2C291F); val glow = Color(0xFF34260E)
}
object MaxSpacing { val xs = 4.dp; val sm = 8.dp; val md = 12.dp; val lg = 20.dp; val xl = 28.dp; val touch = 48.dp }
object MaxShapes { val card = RoundedCornerShape(20.dp); val control = RoundedCornerShape(14.dp); val pill = RoundedCornerShape(50) }
private val palette = darkColorScheme(primary = MaxColors.gold, onPrimary = MaxColors.background, background = MaxColors.background, surface = MaxColors.surface, onSurface = MaxColors.text, onBackground = MaxColors.text, secondary = MaxColors.bright, outline = MaxColors.outline, error = MaxColors.danger)
@Composable fun MaxTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = palette, typography = Typography(
        headlineLarge = MaterialTheme.typography.headlineLarge.copy(fontWeight = FontWeight.Bold),
        headlineMedium = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
        titleLarge = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
        labelSmall = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, letterSpacing = 1.sp)
    ), shapes = Shapes(medium = MaxShapes.control, large = MaxShapes.card)) {
        Surface(Modifier.fillMaxSize(), color = MaxColors.background, contentColor = MaxColors.text) { MaxMotionEnvironment(content) }
    }
}
@Composable fun MaxCard(modifier: Modifier = Modifier, accent: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().clip(MaxShapes.card).background(Brush.linearGradient(listOf(if (accent) MaxColors.glow else MaxColors.elevated, MaxColors.surface, MaxColors.background))).drawWithCache {
        val light = Brush.radialGradient(listOf(MaxColors.bright.copy(alpha = if (accent) .10f else .045f), Color.Transparent), Offset(size.width * .12f, 0f), size.width.coerceAtLeast(1f) * .8f)
        onDrawBehind { drawRect(light) }
    }.border(1.dp, Brush.linearGradient(listOf(MaxColors.bright.copy(alpha = if (accent) .65f else .27f), MaxColors.outline.copy(alpha = .22f), MaxColors.gold.copy(alpha = .16f))), MaxShapes.card).padding(MaxSpacing.lg), verticalArrangement = Arrangement.spacedBy(MaxSpacing.md), content = content)
}
@Composable fun MaxLogo(size: Dp = 48.dp) {
    Box(Modifier.size(size).border(1.dp, MaxColors.gold, MaxShapes.control).background(MaxColors.glow.copy(alpha = .4f), MaxShapes.control), contentAlignment = Alignment.Center) {
        Text("MAX", color = MaxColors.gold, fontWeight = FontWeight.Black, fontSize = if (size > 48.dp) 24.sp else 18.sp)
    }
}
@Composable fun StatusChip(text: String, good: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
    MaxAnimatedStatusDot(good)
    Text(text, Modifier.background((if (good) MaxColors.success else MaxColors.gold).copy(alpha = .08f), MaxShapes.pill).border(1.dp, (if (good) MaxColors.success else MaxColors.gold).copy(alpha = .35f), MaxShapes.pill).padding(horizontal = 12.dp, vertical = 6.dp), color = if (good) MaxColors.success else MaxColors.gold, style = MaterialTheme.typography.labelMedium)
    }
}
@Composable fun PageHeading(title: String, subtitle: String, action: (@Composable () -> Unit)? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(MaxSpacing.sm)) {
        Text(title, style = MaterialTheme.typography.headlineLarge)
        Text(subtitle, color = MaxColors.secondary, style = MaterialTheme.typography.bodyLarge)
        action?.invoke()
    }
}
@Composable fun GoldButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    Button(onClick, modifier.maxPress(interaction).heightIn(min = MaxSpacing.touch), enabled = enabled, interactionSource = interaction, shape = MaxShapes.control, contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp)) {
        if (icon != null) { Icon(icon, null, Modifier.size(21.dp)); Spacer(Modifier.width(8.dp)) }; Text(text, fontWeight = FontWeight.SemiBold)
    }
}
@Composable fun LineButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    OutlinedButton(onClick, modifier.maxPress(interaction).heightIn(min = MaxSpacing.touch), interactionSource = interaction, shape = MaxShapes.control, border = BorderStroke(1.dp, MaxColors.outline)) {
        if (icon != null) { Icon(icon, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp)) }; Text(text)
    }
}
@Composable fun FeatureRow(title: String, detail: String, icon: ImageVector, onClick: () -> Unit, trailing: (@Composable () -> Unit)? = null) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    Row(Modifier.fillMaxWidth().maxPress(interaction).clip(MaxShapes.control).clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick).padding(vertical = 10.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(Modifier.size(44.dp).background(MaxColors.gold.copy(alpha = .07f), MaxShapes.control).border(1.dp, MaxColors.gold.copy(alpha = .12f), MaxShapes.control), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(24.dp), tint = MaxColors.gold) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) { Text(title, fontWeight = FontWeight.SemiBold); Text(detail, style = MaterialTheme.typography.bodySmall, color = MaxColors.secondary) }
        if (trailing == null) Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaxColors.secondary) else trailing()
    }
}
@Composable fun EmptyCard(title: String, detail: String, icon: ImageVector) {
    MaxCard { Icon(icon, null, Modifier.size(32.dp), tint = MaxColors.gold); Text(title, style = MaterialTheme.typography.titleLarge); Text(detail, color = MaxColors.secondary) }
}
