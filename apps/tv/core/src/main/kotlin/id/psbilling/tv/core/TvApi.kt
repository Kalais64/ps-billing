package id.psbilling.tv.core

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class ApiException(val status: Int, message: String) : IOException(message)

/** Transport HTTP dipisah supaya bisa diganti di tes. */
fun interface HttpTransport {
    /** Mengembalikan (status, body). Melempar IOException kalau jaringan putus. */
    fun request(method: String, url: String, headers: Map<String, String>, body: String?): Pair<Int, String>
}

object UrlConnectionTransport : HttpTransport {
    override fun request(method: String, url: String, headers: Map<String, String>, body: String?): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 5_000
            c.readTimeout = 8_000
            c.useCaches = false
            headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = c.responseCode
            val stream = if (code >= 400) c.errorStream else c.inputStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            return code to text
        } finally {
            c.disconnect()
        }
    }
}

/**
 * Klien API TV. Semua keputusan (terkunci atau tidak) datang dari server; TV tidak pernah
 * membuka dirinya sendiri kecuali lewat PIN admin yang dicek server.
 */
class TvApi(baseUrl: String, private val appVersion: String, private val http: HttpTransport = UrlConnectionTransport) {
    val baseUrl: String = baseUrl.trim().trimEnd('/')

    fun register(deviceName: String): Registration {
        val body = JSONObject().put("deviceName", deviceName.take(60)).put("appVersion", appVersion.take(20)).toString()
        return Registration.parse(call("POST", "/api/tv/register", null, body))
    }

    fun state(token: String): TvState = TvState.parse(call("GET", "/api/tv/state", token, null))

    fun verifyPin(token: String, pin: String): Boolean =
        JSONObject(call("POST", "/api/tv/pin", token, JSONObject().put("pin", pin).toString())).optBoolean("ok", false)

    private fun call(method: String, path: String, token: String?, body: String?): String {
        val headers = buildMap {
            put("Accept", "application/json")
            put("x-app-version", appVersion)
            if (token != null) put("Authorization", "Bearer $token")
        }
        val (code, text) = http.request(method, baseUrl + path, headers, body)
        if (code !in 200..299) {
            val msg = runCatching { JSONObject(text).optString("error") }.getOrNull().orEmpty().ifEmpty { "HTTP $code" }
            throw ApiException(code, msg)
        }
        return text
    }
}
