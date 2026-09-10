package ai.max.assistant

import ai.max.assistant.core.*
import androidx.test.core.app.ApplicationProvider
import android.content.Context
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RepairRegressionTest {
    @Test fun packagedWakeModelContainsRecognitionDataNotJustReadme() {
        val assets = ApplicationProvider.getApplicationContext<Context>().assets
        for (name in listOf("am/final.mdl", "conf/model.conf", "graph/HCLr.fst", "graph/Gr.fst", "ivector/final.ie", "uuid")) {
            assets.open("vosk-model-small-en-us-0.15/$name").use { assertTrue("Missing model data: $name", it.read() >= 0) }
        }
    }
    @Test fun publicKnowledgeProducesTrustedLinksAndPlainText() {
        val result = WebTools.parseKnowledge(JSONObject("""{"query":{"search":[{"pageid":123,"title":"Physics","snippet":"A <span>science</span> &amp; more"}]}}"""))
        assertEquals("https://en.wikipedia.org/?curid=123", result.single().url)
        assertEquals("A science & more", result.single().excerpt)
    }
    @Test fun publicApiErrorIsNotSuccessfulEmptyResult() {
        assertTrue(runCatching { WebTools.parseKnowledge(JSONObject("""{"error":{"code":"ratelimited"}}""")) }.exceptionOrNull() is ProviderFailure)
    }
}
