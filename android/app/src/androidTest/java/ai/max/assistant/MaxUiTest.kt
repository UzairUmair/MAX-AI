package ai.max.assistant

import ai.max.assistant.ui.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MaxUiTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    private fun skipSetup() { compose.onAllNodesWithText("Skip setup").fetchSemanticsNodes().takeIf { it.isNotEmpty() }?.let { compose.onNodeWithText("Skip setup").performClick() } }
    @Test fun navigationAndTruthfulWhatsApp() {
        skipSetup()
        compose.onNodeWithText("Center", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Command Center").assertIsDisplayed()
        compose.onNodeWithText("WhatsApp", useUnmergedTree = true).performClick()
        assert(compose.onAllNodesWithText("Coming soon", substring = true, ignoreCase = true).fetchSemanticsNodes().isNotEmpty())
        compose.onAllNodesWithText("Connected", substring = false).assertCountEquals(0)
    }
    @Test fun settingsAndChatListOpen() {
        skipSetup(); compose.onNodeWithText("Chats", useUnmergedTree = true).performClick()
        compose.onNodeWithText("New chat").assertExists()
        compose.onNodeWithText("Settings", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Customize MAX to work the way you do.").assertIsDisplayed()
    }
    @Test fun memoryAndContactsDestinations() {
        skipSetup(); compose.onNodeWithText("Center", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Contacts", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Add contact").assertExists()
        compose.onNodeWithContentDescription("Back").performClick()
        compose.onNodeWithText("Memory", useUnmergedTree = true).performScrollTo().performClick()
        compose.onNodeWithText("Add memory").assertExists()
    }
}
