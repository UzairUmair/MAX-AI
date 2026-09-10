package ai.max.assistant

import ai.max.assistant.ui.*
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h800dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CompactUiTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @org.junit.After fun restoreOnboarding() = kotlinx.coroutines.runBlocking {
        (compose.activity.application as MaxApplication).graph.preferences.set("onboarding", false)
    }
    @Test fun resultsUseOnlyPassOrFail() {
        compose.runOnUiThread { compose.activity.setContent { MaxTheme { Column { CompactTestResult(true); CompactTestResult(false) } } } }
        compose.onNodeWithText("PASS").assertIsDisplayed()
        compose.onNodeWithText("FAIL").assertIsDisplayed()
        capture("compact-results")
    }
    @Test fun voiceHasClickableOrbAndReadableControlsWithoutBottomNav() {
        compose.waitUntil(10000) { compose.onAllNodesWithText("Skip setup").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Skip setup").performClick()
        compose.runOnUiThread {
            org.robolectric.util.ReflectionHelpers.callInstanceMethod<Unit>(compose.activity, "onNewIntent",
                org.robolectric.util.ReflectionHelpers.ClassParameter.from(Intent::class.java, Intent(compose.activity.intent).putExtra("voice", true)))
        }
        compose.onNodeWithContentDescription("MAX idle").assertHasClickAction()
        compose.onAllNodesWithText("Home", substring = false).assertCountEquals(0)
        compose.onAllNodes(hasScrollAction()).onFirst().performScrollToNode(hasText("Keyboard"))
        compose.onNodeWithText("Keyboard").assertIsDisplayed()
        capture("voice-controls-360")
    }
    private fun capture(name: String) = compose.runOnIdle {
        val view = compose.activity.window.decorView
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        val directory = File("build/reports/screenshots").apply { mkdirs() }
        File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }
}
