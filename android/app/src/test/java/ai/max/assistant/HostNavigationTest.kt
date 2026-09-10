package ai.max.assistant

import android.graphics.Bitmap
import android.graphics.Canvas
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
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class HostNavigationTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @Test fun mainDestinationsAndLocalScreensNavigate() {
        compose.waitUntil(10000) { compose.onAllNodesWithText("Skip setup").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Skip setup").performClick()
        compose.onNodeWithText("How can I help?").assertIsDisplayed()
        screenshot("home")
        compose.onNodeWithText("Chats", useUnmergedTree = true).performClick()
        compose.onNodeWithText("New chat").assertIsDisplayed()
        screenshot("chats")
        compose.onNodeWithText("Center", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Command Center").assertIsDisplayed()
        screenshot("center")
        compose.onNodeWithText("Contacts", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Add contact").assertIsDisplayed()
        screenshot("contacts")
        compose.onNodeWithContentDescription("Back").performClick()
        compose.onAllNodes(hasScrollAction()).onFirst().performScrollToNode(hasText("Memory"))
        compose.onNodeWithText("Memory", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Add memory").assertIsDisplayed()
        screenshot("memory")
        compose.onNodeWithText("Activity", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Your actions, messages and system events.").assertIsDisplayed()
        screenshot("activity")
        compose.onNodeWithText("Settings", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Customize MAX to work the way you do.").assertIsDisplayed()
        screenshot("settings")
    }
    private fun screenshot(name: String) {
        compose.runOnIdle {
            val view = compose.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            val directory = File("build/reports/screenshots").apply { mkdirs() }
            File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }
}
