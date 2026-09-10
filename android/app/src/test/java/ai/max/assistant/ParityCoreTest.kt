package ai.max.assistant

import ai.max.assistant.core.*
import ai.max.assistant.data.*
import ai.max.assistant.ui.*
import java.time.*
import org.junit.Assert.*
import org.junit.Test

class ParityCoreTest {
    @Test fun reminderKeepsClockMinutesAndRejectsAmbiguousTimes() {
        val now = ZonedDateTime.of(2026, 9, 8, 9, 0, 0, 0, ZoneId.of("Asia/Karachi"))
        assertEquals(now.toLocalDate().plusDays(1).atTime(20, 30), reminderTime("remind me tomorrow at 8:30 pm", now)?.toLocalDateTime())
        assertEquals(now.plusMinutes(20), reminderTime("remind me in 20 minutes", now))
        assertNull(reminderTime("remind me at 8 baje", now))
        assertNull(reminderTime("remind me at 23 pm", now))
        assertNull(reminderTime("remind me at 8:90 pm", now))
    }
    @Test fun questionsAboutActionsDoNotExecuteThem() {
        listOf("How can I call Sam?", "How would I open Chrome?", "Explain volume up", "What happens if I call Sam?").forEach {
            assertEquals(CommandIntent.CHAT, IntentEngine.parse(it).intent)
        }
    }
    @Test fun everyVoicePhaseMapsWithoutPretendingToListen() {
        VoicePhase.entries.forEach { phase ->
            val mapped = VoiceState(phase = phase).orbState()
            assertEquals(when (phase) { VoicePhase.DORMANT -> OrbMode.IDLE; VoicePhase.WAKING -> OrbMode.WAKE_DETECTED; else -> OrbMode.valueOf(phase.name) }, mapped.mode)
        }
        assertFalse(VoiceState(phase = VoicePhase.ERROR).orbState().providerHealthy)
    }
    @Test fun motionStopsWhenHiddenOrReducedOrSavingBattery() {
        assertTrue(motionPolicy(true, true, false, false).continuous)
        assertFalse(motionPolicy(false, true, false, false).continuous)
        assertEquals(0, motionPolicy(true, false, false, false).duration)
        assertEquals(MotionMode.BALANCED, motionPolicy(true, true, true, false).mode)
        assertFalse(motionPolicy(true, true, false, true).continuous)
    }
    @Test fun audioLevelsAreBoundedAndPeriodsHaveDifferentSpeeds() {
        assertEquals(0f, safeLevel(Float.NaN)); assertEquals(1f, safeLevel(8f)); assertEquals(0f, safeLevel(-1f))
        assertTrue(orbPeriod(OrbMode.THINKING) < orbPeriod(OrbMode.LISTENING))
        assertTrue(orbPeriod(OrbMode.LISTENING) < orbPeriod(OrbMode.WAKE_READY))
    }
    @Test fun nativeAndRomanUrduContactsResolveByExplicitNameBeforeRelation() {
        val explicit = Contact(name = "Sam", phone = "+12025550101", relationship = "FRIEND")
        val brother = Contact(name = "Alex", phone = "+12025550102", relationship = "BROTHER")
        assertTrue(PersonalRecall.contactScore("Sam mere bhai ko call karo", explicit) > PersonalRecall.contactScore("Sam mere bhai ko call karo", brother))
        assertEquals(20, PersonalRecall.contactScore("میرے بھائی کو کال کرو", brother))
        assertEquals(0, PersonalRecall.contactScore("call Samantha", explicit))
    }
    @Test fun memoryRanksConceptsAcrossScripts() {
        val brother = Memory(content = "Sam mera bhai hai")
        val father = Memory(content = "Alex is my father")
        assertTrue(PersonalRecall.memoryScore("میرے بھائی کا نام", brother) > 0)
        assertEquals(0, PersonalRecall.memoryScore("Mere bhai ka naam kya hai", father))
    }
    @Test fun whatsappHistoryDoesNotBecomeWhatsAppDispatch() {
        assertEquals(CommandIntent.HISTORY_QUERY, IntentEngine.parse("Last week WhatsApp ke bare mein kya discuss kiya tha?").intent)
        assertEquals(CommandIntent.WHATSAPP, IntentEngine.parse("Send a WhatsApp message").intent)
        assertEquals(CommandIntent.PC_COMMAND, IntentEngine.parse("VS Code mein MAX project kholo").intent)
        assertEquals(CommandIntent.CHAT, IntentEngine.parse("Do not call Sam").intent)
    }
    @Test fun explicitMemoryAndUrduCallIntent() {
        assertEquals("Sam mera bhai hai", IntentEngine.parse("Sam mera bhai hai, remember this.").argument)
        assertEquals(CommandIntent.CONTACT_CALL, IntentEngine.parse("ماما کو کال کرو").intent)
    }
    @Test fun historyUsesCalendarBoundariesAcrossDaylightSaving() {
        val now = ZonedDateTime.of(2026, 3, 9, 12, 0, 0, 0, ZoneId.of("America/New_York"))
        val range = historyRange("Yesterday what did we discuss?", now)
        assertEquals(23 * 60 * 60 * 1000L, range.until - range.from)
        assertEquals(LocalDate.of(2026, 3, 8), Instant.ofEpochMilli(range.from).atZone(now.zone).toLocalDate())
    }
}
