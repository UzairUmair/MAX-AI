package ai.max.assistant

import ai.max.assistant.assistant.MaxVoiceInteractionService
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AssistantManifestTest {
    @Test fun androidAssistantMetadataPassesPlatformParser() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val info = context.packageManager.getServiceInfo(ComponentName(context, MaxVoiceInteractionService::class.java), PackageManager.GET_META_DATA)
        val parserClass = Class.forName("android.service.voice.VoiceInteractionServiceInfo")
        val parser = parserClass.getConstructor(PackageManager::class.java, ServiceInfo::class.java).newInstance(context.packageManager, info)
        assertNull(parserClass.getMethod("getParseError").invoke(parser))
        assertEquals("ai.max.assistant.assistant.MaxRecognitionService", parserClass.getMethod("getRecognitionService").invoke(parser))
        assertEquals("android.permission.BIND_VOICE_INTERACTION", info.permission)
    }
}
