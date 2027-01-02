package com.moonbazaar.helper.data

import android.content.Context
import android.os.Build
import android.util.Log
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Android 心跳上报（v1.0.10）。
 * - 启动 / 回到前台 / 每 6 小时定时真正 POST /api/stats/heartbeat（不再只请求 /api/config，也不依赖桌面 HMAC / dailySecret）。
 * - 请求头 X-Client: Android + 正常 Android UA；请求体含 deviceId / version / app_version / platform=Android。
 * - 服务端按设备 120s 幂等 + 每 IP 限流；失败本地重试 3 次并写 logcat（tag=MbHeartbeat），不阻塞启动、不上报任何密钥。
 */
object AndroidHeartbeat {
    const val VERSION_NAME = "1.0.10"
    const val APP_VERSION = "android-v1.0.10"
    const val PLATFORM = "Android"
    const val TAG = "MbHeartbeat"
    private const val ENDPOINT = "/api/stats/heartbeat"
    private const val PERIOD_HOURS = 6L
    private const val FOREGROUND_MIN_INTERVAL_MS = 60_000L

    private val started = AtomicBoolean(false)
    private val lastAttemptAt = AtomicLong(0L)
    private val lastSuccessAt = AtomicLong(0L)
    private val lastForegroundAt = AtomicLong(0L)
    private val executor: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "MbHeartbeat").apply { isDaemon = true }
    }
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    /** 应用启动时调用：立即上报一次，并按固定周期继续上报。幂等，多次调用无副作用。 */
    fun start(context: Context, deviceIdProvider: () -> String) {
        if (!started.compareAndSet(false, true)) return
        val app = context.applicationContext
        executor.execute { attemptWithRetry(app, deviceIdProvider) }
        executor.scheduleWithFixedDelay({
            runCatching { attemptWithRetry(app, deviceIdProvider) }
                .onFailure { Log.w(TAG, "periodic heartbeat error: ${it.javaClass.simpleName}") }
        }, PERIOD_HOURS, PERIOD_HOURS, TimeUnit.HOURS)
    }

    /** 应用回到前台时调用：60 秒内不重复触发，随后在后台线程真正请求心跳接口。 */
    fun onForeground(context: Context, deviceIdProvider: () -> String) {
        val now = System.currentTimeMillis()
        val prev = lastForegroundAt.get()
        if (now - prev < FOREGROUND_MIN_INTERVAL_MS) return
        if (!lastForegroundAt.compareAndSet(prev, now)) return
        val app = context.applicationContext
        executor.execute {
            runCatching { attemptWithRetry(app, deviceIdProvider) }
                .onFailure { Log.w(TAG, "foreground heartbeat error: ${it.javaClass.simpleName}") }
        }
    }

    private fun attemptWithRetry(context: Context, deviceIdProvider: () -> String) {
        val deviceId = runCatching { deviceIdProvider() }.getOrDefault("")
        if (deviceId.isBlank()) {
            Log.w(TAG, "heartbeat skipped: empty deviceId")
            return
        }
        var ok = false
        for (attempt in 1..3) {
            ok = runOnce(context, deviceId)
            if (ok) break
            if (attempt < 3) {
                try { Thread.sleep(1500L * attempt) } catch (_: InterruptedException) { return }
            }
        }
        if (!ok) Log.w(TAG, "heartbeat failed after retries; device=${deviceId.take(12)}…")
    }

    /** 单次同步心跳（可在后台线程调用；由 dispatcher 心跳入口复用）。返回是否成功写入 D1。 */
    fun runOnce(context: Context, deviceId: String): Boolean {
        if (deviceId.isBlank()) return false
        lastAttemptAt.set(System.currentTimeMillis())
        return try {
            val payload = JSONObject().apply {
                put("deviceId", deviceId)
                put("version", VERSION_NAME)
                put("app_version", APP_VERSION)
                put("platform", PLATFORM)
                put("client", "Android")
            }.toString()
            val req = Request.Builder()
                .url("${AppConfig.BASE_URL.trimEnd('/')}$ENDPOINT")
                .header("Content-Type", "application/json; charset=utf-8")
                .header("Accept", "application/json")
                .header("X-Client", "Android")
                .header("X-App-Version", APP_VERSION)
                .header("User-Agent", userAgent())
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()
            client.newCall(req).execute().use { resp ->
                val body: String = runCatching { resp.body?.string() ?: "" }.getOrDefault("")
                if (resp.isSuccessful) {
                    lastSuccessAt.set(System.currentTimeMillis())
                    Log.i(TAG, "heartbeat ok HTTP ${resp.code} version=$VERSION_NAME")
                    true
                } else {
                    Log.w(TAG, "heartbeat HTTP ${resp.code}: ${body.take(120)}")
                    false
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "heartbeat request failed: ${e.javaClass.simpleName}: ${e.message ?: ""}")
            false
        }
    }

    fun userAgent(): String {
        val release = Build.VERSION.RELEASE ?: "14"
        val model = (Build.MODEL ?: "Android").replace(Regex("[^A-Za-z0-9 _.-]"), "").ifBlank { "Android" }
        return "Mozilla/5.0 (Linux; Android $release; $model) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 MoonBazaarHelper/$VERSION_NAME"
    }
}
