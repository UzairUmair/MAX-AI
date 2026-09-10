package ai.max.assistant

import ai.max.assistant.core.*
import org.junit.Assert.*
import org.junit.Test

class CoreTest {
    @Test fun wakeRequiresExactPhraseAndConfidence() {
        assertTrue(validWake("Hey MAX!", .95, false))
        assertFalse(validWake("max", 1.0, false))
        assertFalse(validWake("hey max", .7, false))
        assertFalse(validWake("hey max", .99, true))
        assertFalse(validWake("hey max tell me", .99, false))
        assertFalse(validWake("fan noise", 1.0, false))
    }
    @Test fun noiseAndRecoveryDoNotExtendConversationDeadline() {
        val deadline = IdleDeadline()
        deadline.listening(1000)
        assertFalse(deadline.expired(18999))
        deadline.listening(10000)
        assertTrue(deadline.expired(19000))
        deadline.realTurn()
        assertFalse(deadline.expired(100000))
        deadline.listening(50000)
        assertTrue(deadline.expired(68000))
    }
    @Test fun timeoutClampedToPcContract() {
        val deadline = IdleDeadline()
        deadline.listening(0, 999)
        assertFalse(deadline.expired(19999)); assertTrue(deadline.expired(20000))
        deadline.clear(); assertFalse(deadline.expired(Long.MAX_VALUE))
    }
    @Test fun dormantAndErrorAreNeverOnline() {
        listOf(VoicePhase.DORMANT, VoicePhase.WAKE_READY, VoicePhase.RECOVERING, VoicePhase.ERROR).forEach { assertEquals("MAX", notificationTitle(VoiceState(phase = it))) }
        assertEquals("MAX • ONLINE", notificationTitle(VoiceState(phase = VoicePhase.LISTENING)))
    }
    @Test fun placeholderAndWindowsCapabilitiesAreTruthful() {
        assertEquals(CapabilityStatus.COMING_SOON, WhatsAppPlaceholderProvider().status)
        assertEquals(CapabilityStatus.COMING_SOON, ToolRegistry().tools.single { it.name == "WhatsApp" }.status)
        assertEquals(CapabilityStatus.UNAVAILABLE_ON_ANDROID, ToolRegistry().tools.single { it.name == "Windows PowerShell" }.status)
    }
    @Test fun internationalContactNormalization() {
        assertEquals("+923001234567", normalizePhone("0300 1234567"))
        assertEquals("+442012345678", normalizePhone("0044 20 1234 5678"))
        assertNull(normalizePhone("+000000000")); assertNull(normalizePhone("not a number"))
        assertNull(normalizePhone("123"))
    }
}
