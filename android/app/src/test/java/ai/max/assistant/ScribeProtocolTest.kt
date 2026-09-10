package ai.max.assistant

import ai.max.assistant.core.*
import android.util.Base64
import kotlinx.coroutines.*
import okhttp3.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ScribeProtocolTest {
    private val started = """{"message_type":"session_started","config":{"audio_format":"pcm_16000","sample_rate":16000,"model_id":"scribe_v2_realtime"}}"""
    @Test fun handshakeTestUsesNoAudioAndClosesSocket() = runBlocking {
        val socket = mock(WebSocket::class.java)
        val vault = mock(SecureVault::class.java); `when`(vault.get("elevenlabs")).thenReturn("fixture")
        val factory = object : WebSocket.Factory { override fun newWebSocket(request: Request, listener: WebSocketListener): WebSocket {
            assertEquals("fixture", request.header("xi-api-key")); assertEquals("pcm_16000", request.url.queryParameter("audio_format"))
            listener.onMessage(socket, started); return socket
        } }
        assertTrue(ScribeStt(vault, factory).testConnection().contains("Microphone/transcription: NOT TESTED"))
        verify(socket).cancel(); verify(socket, never()).send(anyString())
        Unit
    }
    @Test fun onlyCommittedTranscriptFinishesAndPcmIsLittleEndian() = runBlocking {
        val socket = mock(WebSocket::class.java); val sent = mutableListOf<String>()
        `when`(socket.send(anyString())).thenAnswer { sent += it.arguments[0] as String; true }
        var partial = ""
        val session = ScribeStt.Session({ partial = it }); session.socket = socket
        session.onMessage(socket, started); session.ready.await()
        session.send(ShortArray(1600) { 0x1234 }, 1600)
        val chunk = JSONObject(sent.single())
        val bytes = Base64.decode(chunk.getString("audio_base_64"), Base64.DEFAULT)
        assertEquals(3200, bytes.size); assertEquals(0x34, bytes[0].toInt()); assertEquals(0x12, bytes[1].toInt())
        session.onMessage(socket, """{"message_type":"partial_transcript","text":"partial"}""")
        assertEquals("partial", partial)
        session.onMessage(socket, """{"message_type":"committed_transcript","text":"final"}""")
        assertEquals("final", session.finish()); assertTrue(JSONObject(sent.last()).getBoolean("commit")); session.close()
    }
    @Test fun authAndRateErrorsRemainDistinct() = runBlocking {
        listOf("auth_error" to ProviderError.INVALID_API_KEY, "rate_limited" to ProviderError.RATE_LIMITED, "quota_exceeded" to ProviderError.QUOTA).forEach { (type, expected) ->
            val session = ScribeStt.Session({}); val socket = mock(WebSocket::class.java); session.socket = socket
            session.onMessage(socket, """{"message_type":"$type","error":"sensitive provider text"}""")
            val error = runCatching { session.ready.await() }.exceptionOrNull() as ProviderFailure
            assertEquals(expected, error.code); assertFalse(error.message!!.contains("sensitive")); session.close()
        }
    }
    @Test fun mismatchedAudioConfigurationFailsBeforeRecording() = runBlocking {
        val session = ScribeStt.Session({}); val socket = mock(WebSocket::class.java); session.socket = socket
        session.onMessage(socket, started.replace("16000", "48000"))
        assertTrue(runCatching { session.ready.await() }.exceptionOrNull() is ProviderFailure); session.close()
    }
    @Test fun closedSessionIgnoresLateTranscript() {
        var received = false; val session = ScribeStt.Session({ received = true }); val socket = mock(WebSocket::class.java); session.socket = socket
        session.close(); session.onMessage(socket, """{"message_type":"partial_transcript","text":"late"}""")
        assertFalse(received)
    }
}
