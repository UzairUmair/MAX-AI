package ai.max.assistant

import ai.max.assistant.ui.*
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class OrbVisualTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @Test fun deterministicVoiceStatesAndReducedMotion() {
        var mode by mutableStateOf(OrbMode.IDLE)
        var reduced by mutableStateOf(false)
        compose.runOnUiThread { compose.activity.setContent { MaxTheme {
            CompositionLocalProvider(LocalMaxMotion provides MotionPolicy(if (reduced) MotionMode.REDUCED else MotionMode.FULL)) {
                Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("MAX • ${mode.name}")
                    MaxOrb(MaxOrbUiState(mode, .55f, .45f), Modifier.fillMaxWidth(), frozenSeconds = 3f)
                    Text(if (reduced) "Reduced motion" else "Frozen visual test · 3 seconds")
                }
            }
        } } }
        for (state in listOf(OrbMode.IDLE, OrbMode.WAKE_READY, OrbMode.LISTENING, OrbMode.THINKING, OrbMode.SPEAKING, OrbMode.ERROR)) {
            compose.runOnIdle { mode = state }
            compose.onNodeWithContentDescription("MAX ${state.name.lowercase().replace('_', ' ')}").assertIsDisplayed()
            capture(state.name.lowercase())
        }
        compose.runOnIdle { reduced = true; mode = OrbMode.LISTENING }
        compose.onNodeWithText("Reduced motion").assertIsDisplayed()
        capture("reduced")
    }
    private fun capture(name: String) = compose.runOnIdle {
        val view = compose.activity.window.decorView
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        val directory = File("build/reports/screenshots/orb").apply { mkdirs() }
        File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }
}
