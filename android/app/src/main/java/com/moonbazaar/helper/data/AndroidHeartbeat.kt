package com.moonbazaar.helper.data

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Android 心跳上报（云端统计识别 X-Client: Android / platform=Android / app_version=android-v1.0.1）。
 * 复用与桌面端一致的 HMAC-SHA256 签名契约，失败仅记日志，不影响业务。
 */
object AndroidHeartbeat {
    const val APP_VERSION = "android-v1.0.1"
    const val PLATFORM = "Android"

    private val executor = Executors.newSingleThreadExecutor()
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    fun start(context: Context, deviceIdProvider: () -> String) {
        executor.execute { runOnce(context.applicationContext, deviceIdProvider()) }
    }

    fun runOnce(context: Context, deviceId: String): Boolean {
        if (deviceId.isBlank()) return false
        return try {
            val secret = fetchDailySecret() ?: return false
            val payload = JSONObject().apply {
                put("deviceId", deviceId)
                put("version", APP_VERSION)
                put("app_version", APP_VERSION)
                put("platform", PLATFORM)
            }.toString()
            val timestamp = System.currentTimeMillis().toString()
            val nonce = UUID.randomUUID().toString().replace("-", "")
            val bodyHash = sha256Hex(payload)
            val message = "POST\n/api/stats/heartbeat\n$timestamp\n$nonce\n$bodyHash"
            val sig = hmacSha256Hex(secret, message)
            val req = Request.Builder()
                .url("${AppConfig.BASE_URL.trimEnd('/')}/api/stats/heartbeat")
                .header("Content-Type", "application/json; charset=utf-8")
                .header("Accept", "application/json")
                .header("X-Client", "Android")
                .header("X-Timestamp", timestamp)
                .header("X-Nonce", nonce)
                .header("X-Signature", sig)
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()
            client.newCall(req).execute().use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    private fun fetchDailySecret(): String? = try {
        val req = Request.Builder()
            .url("${AppConfig.BASE_URL.trimEnd('/')}/api/config")
            .header("X-Client", "Android")
            .header("Accept", "application/json")
            .get().build()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return null
            val body = resp.body?.string().orEmpty()
            val obj = JSONObject(body)
            val cfg = obj.optJSONObject("config") ?: obj
            cfg.optString("dailySecret").ifBlank { null }
        }
    } catch (_: Exception) { null }

    private fun sha256Hex(s: String): String {
        val d = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8))
        return d.joinToString("") { "%02x".format(it) }
    }

    private fun hmacSha256Hex(secret: String, message: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return mac.doFinal(message.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
