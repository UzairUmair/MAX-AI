package ai.max.assistant.core

import java.io.IOException
import java.net.*
import kotlinx.coroutines.*
import okhttp3.Response

enum class ProviderError { NO_API_KEY, INVALID_API_KEY, ACCESS_DENIED, NO_INTERNET, DNS_ERROR, TIMEOUT, RATE_LIMITED, QUOTA, MODEL_NOT_FOUND, MODEL_NOT_SUPPORTED, BAD_REQUEST, PROVIDER_UNAVAILABLE, INVALID_RESPONSE, NETWORK_ERROR }
class ProviderFailure(message: String, val code: ProviderError = ProviderError.PROVIDER_UNAVAILABLE, val httpStatus: Int? = null, val retryAfterSeconds: Long? = null) : IOException(message)
fun providerHttpFailure(response: Response): ProviderFailure {
    val hint = runCatching { response.peekBody(16384).string().lowercase() }.getOrDefault("")
    val code = when {
        response.code == 401 || (response.code == 400 && ("api_key_invalid" in hint || "api key not valid" in hint)) -> ProviderError.INVALID_API_KEY
        response.code == 403 -> ProviderError.ACCESS_DENIED
        response.code == 404 -> ProviderError.MODEL_NOT_FOUND
        response.code == 429 && ("quota_exceeded" in hint || "insufficient_quota" in hint) -> ProviderError.QUOTA
        response.code == 429 -> ProviderError.RATE_LIMITED
        response.code == 408 || response.code == 504 -> ProviderError.TIMEOUT
        response.code in 400..499 -> ProviderError.BAD_REQUEST
        else -> ProviderError.PROVIDER_UNAVAILABLE
    }
    return ProviderFailure("${code.name.replace('_', ' ')} (HTTP ${response.code}).", code, response.code, response.header("Retry-After")?.toLongOrNull())
}
fun normalizedProviderFailure(error: Throwable): ProviderFailure = when (error) {
    is ProviderFailure -> error
    is UnknownHostException -> ProviderFailure("DNS lookup failed. Check the network.", ProviderError.DNS_ERROR)
    is SocketTimeoutException, is TimeoutCancellationException -> ProviderFailure("Provider request timed out.", ProviderError.TIMEOUT)
    is ConnectException, is NoRouteToHostException -> ProviderFailure("Network connection unavailable.", ProviderError.NO_INTERNET)
    is IOException -> ProviderFailure("Network request interrupted.", ProviderError.NETWORK_ERROR)
    else -> ProviderFailure("Provider returned an invalid response.", ProviderError.INVALID_RESPONSE)
}
suspend fun <T> providerDeadline(milliseconds: Long, action: suspend () -> T): T =
    withTimeoutOrNull(milliseconds) { action() } ?: throw ProviderFailure("Provider operation timed out.", ProviderError.TIMEOUT)
