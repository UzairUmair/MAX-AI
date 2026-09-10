package ai.max.assistant

import ai.max.assistant.ui.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import android.graphics.Bitmap
import android.graphics.Canvas
import org.junit.Assert.*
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
class HostUiTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @Test fun whatsappRuntimeHasNoFabricatedConnectivity() {
        var actions = 0
        compose.runOnUiThread { compose.activity.setContent { MaxTheme { WhatsAppScreen({ actions++ }, {}) } } }
        compose.onNodeWithText("WhatsApp integration").assertIsDisplayed()
        compose.onNodeWithText("Open WhatsApp").performClick()
        assertEquals(1, actions)
        compose.onAllNodesWithText("Connected", substring = false).assertCountEquals(0)
        compose.onAllNodesWithText("Subhan", substring = true).assertCountEquals(0)
        val directory = File("build/reports/screenshots").apply { mkdirs() }
        compose.runOnIdle {
            val view = compose.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            File(directory, "whatsapp-runtime.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }
}
