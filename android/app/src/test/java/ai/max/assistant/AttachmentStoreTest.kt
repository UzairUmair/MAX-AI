package ai.max.assistant

import ai.max.assistant.core.*
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.mock
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AttachmentStoreTest {
    @Test fun listsLocalMetadataAndDeletesOnlyChosenAttachment() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = AttachmentStore(context, mock(ProviderClient::class.java), mock(SecureVault::class.java))
        val id = UUID.randomUUID().toString()
        val directory = File(context.filesDir, "attachments").apply { mkdirs() }
        val bin = File(directory, "$id.bin").apply { writeText("fixture") }
        val meta = File(directory, "$id.json").apply { writeText("""{"name":"Fixture.txt","mime":"text/plain","size":7}""") }
        val untouched = File(directory, "unrelated.txt").apply { writeText("keep") }
        try {
            assertTrue(store.list().any { it.id == id && it.name == "Fixture.txt" })
            assertTrue(runCatching { store.delete("../unrelated") }.isFailure)
            store.delete(id)
            assertFalse(bin.exists()); assertFalse(meta.exists()); assertTrue(untouched.exists())
        } finally { bin.delete(); meta.delete(); untouched.delete() }
    }
}
