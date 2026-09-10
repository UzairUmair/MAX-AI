package ai.max.assistant.data

import android.content.Context
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.first

private val Context.maxDataStore by preferencesDataStore("max_settings")
data class Settings(val name: String = "", val memory: Boolean = true, val onboarding: Boolean = false, val alwaysReady: Boolean = false, val continuous: Boolean = true, val speechSpeed: Float = 1f, val model: String = "gemini-2.5-flash", val voice: String = "Charon", val elevenVoice: String = "", val timeout: Int = 18, val provider: String = "gemini", val elevenModel: String = "eleven_flash_v2_5", val ttsFallback: Boolean = true, val sttProvider: String = "gemini", val clickSounds: Boolean = true)
class Preferences(private val context: Context) {
    val settings = context.maxDataStore.data.map { p -> Settings(
        name = p[stringPreferencesKey("name")] ?: "", memory = p[booleanPreferencesKey("memory")] ?: true,
        onboarding = p[booleanPreferencesKey("onboarding")] ?: false, alwaysReady = p[booleanPreferencesKey("alwaysReady")] ?: false,
        continuous = p[booleanPreferencesKey("continuous")] ?: true, speechSpeed = p[floatPreferencesKey("speechSpeed")] ?: 1f,
        model = p[stringPreferencesKey("model")] ?: "gemini-2.5-flash", voice = p[stringPreferencesKey("voice")] ?: "Charon",
        elevenVoice = p[stringPreferencesKey("elevenVoice")] ?: "", timeout = p[intPreferencesKey("timeout")] ?: 18,
        provider = p[stringPreferencesKey("provider")] ?: "gemini",
        elevenModel = p[stringPreferencesKey("elevenModel")] ?: "eleven_flash_v2_5", ttsFallback = p[booleanPreferencesKey("ttsFallback")] ?: true,
        sttProvider = p[stringPreferencesKey("sttProvider")] ?: "gemini", clickSounds = p[booleanPreferencesKey("clickSounds")] ?: true
    ) }
    suspend fun set(key: String, value: String) { context.maxDataStore.edit {
        it[stringPreferencesKey(key)] = value
        if (key == "model") it[stringPreferencesKey("model_${it[stringPreferencesKey("provider")] ?: "gemini"}")] = value
    } }
    suspend fun diagnostic(provider: String, value: String) { context.maxDataStore.edit { it[stringPreferencesKey("last_test_$provider")] = value } }
    suspend fun lastDiagnostic(provider: String): String = context.maxDataStore.data.first()[stringPreferencesKey("last_test_$provider")].orEmpty()
    suspend fun geminiInputModel(): String {
        val p = context.maxDataStore.data.first()
        return if ((p[stringPreferencesKey("provider")] ?: "gemini") == "gemini")
            p[stringPreferencesKey("model")] ?: "gemini-2.5-flash"
        else p[stringPreferencesKey("model_gemini")] ?: "gemini-2.5-flash"
    }
    suspend fun set(key: String, value: Boolean) { context.maxDataStore.edit { it[booleanPreferencesKey(key)] = value } }
    suspend fun speed(value: Float) { context.maxDataStore.edit { it[floatPreferencesKey("speechSpeed")] = value.coerceIn(0.7f, 1.3f) } }
    suspend fun provider(id: String, defaultModel: String) { context.maxDataStore.edit {
        val previous = it[stringPreferencesKey("provider")] ?: "gemini"
        it[stringPreferencesKey("model_$previous")] = it[stringPreferencesKey("model")] ?: "gemini-2.5-flash"
        it[stringPreferencesKey("provider")] = id
        it[stringPreferencesKey("model")] = it[stringPreferencesKey("model_$id")] ?: defaultModel
    } }
}
