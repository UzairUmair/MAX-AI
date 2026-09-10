package ai.max.assistant.assistant

import ai.max.assistant.MaxApplication
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionService
import android.speech.SpeechRecognizer

/** Required assistant metadata component; delegates capture to the existing session owner. */
class MaxRecognitionService : RecognitionService() {
    private val voice get() = (application as MaxApplication).graph.voice
    override fun onStartListening(intent: Intent, listener: Callback) {
        voice.recognizeOnce(
            onReady = { runCatching { listener.readyForSpeech(Bundle()) } },
            onResult = { text -> runCatching { listener.results(Bundle().apply { putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(text)) }) } },
            onError = { error -> runCatching { listener.error(error) } }
        )
    }
    override fun onStopListening(listener: Callback) { voice.finishRecognition() }
    override fun onCancel(listener: Callback) { voice.cancelRecognition() }
    override fun onDestroy() { voice.cancelRecognition(); super.onDestroy() }
}
