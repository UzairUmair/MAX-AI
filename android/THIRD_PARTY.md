# Wake engine and platform references

Vosk was selected after checking its Android support, offline operation, custom constrained vocabulary, published model and Apache-2.0 license. This build pins Vosk Android and its English model at 0.3.75 and JNA at 5.18.1. APK ABIs are ARM64 and x86_64; 32-bit-only phones are not supported by this build.

- [Vosk Android integration](https://alphacephei.com/vosk/android)
- [Vosk model catalog and licensing](https://alphacephei.com/vosk/models)
- [Vosk source and Apache-2.0 license](https://github.com/alphacep/vosk-api)
- [Published Vosk Android artifact](https://repo.maven.apache.org/maven2/com/alphacephei/vosk-android/0.3.75/)
- [Published small English model artifact](https://repo.maven.apache.org/maven2/com/alphacephei/vosk-model-en/0.3.75/)
- [JNA licensing](https://github.com/java-native-access/jna/blob/master/LICENSE)

The small model and native libraries are bundled for offline wake detection. The recognizer does not require a vendor key or dormant network connection. It is a software ASR-based keyword detector: battery draw, memory usage, false-wake rate and accent sensitivity must be measured on target devices before public release. No claim is made that this equals proprietary low-power DSP wake detection.

Platform implementation references:

- [Microphone foreground-service requirements](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone)
- [Background foreground-service restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
- [VoiceInteractionService](https://developer.android.com/reference/android/service/voice/VoiceInteractionService)
- [RoleManager assistant role](https://developer.android.com/reference/android/app/role/RoleManager#ROLE_ASSISTANT)
- [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation)
- [Robolectric host-test configuration](https://robolectric.org/configuring/)

Dependencies retain their supplied license metadata. A consolidated third-party notices screen and final distribution-license audit should be included in public release preparation.
