package com.moonbazaar.helper.bridge

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap

/**
 * 云端 UI/插件/配置热更新（仅公开资源）。
 * 启动异步拉取清单 → ECDSA P-256 验签 → 逐文件 SHA-256 校验 → 缓存到应用私有目录。
 * 断网、验签失败、哈希不匹配、最低客户端版本不满足或回退开关关闭时静默返回空集合，
 * 使用内置默认 UI，不白屏、不崩溃，也不触发完整性报警。
 */
object MbHotUpdate {
    private const val MANIFEST_URL = "https://api.moonbazaar.de5.net/ui/android/manifest.json"
    private const val CLIENT_VERSION = "1.0.4"
    private const val PUBLIC_KEY_SPKI =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEeUD5F2SsjZbEAeMOqOVQ40dpHAM+borrxVZ/OADm3ly93dvG7S72wUAC3YrxVmwDZixLZaV9pQa71UGVluuyPw=="

    private val cache = ConcurrentHashMap<String, String>()
    @Volatile private var ready = false

    fun bundle(): Map<String, String> = if (ready) HashMap(cache) else emptyMap()

    fun fetchAsync(context: Context, onReady: (Map<String, String>) -> Unit) {
        Thread {
            runCatching { fetch(context.filesDir) }
                .onSuccess { map ->
                    cache.clear()
                    cache.putAll(map)
                    ready = true
                    if (map.isNotEmpty()) onReady(HashMap(map))
                }
                .onFailure { ready = false }
        }.start()
    }

    private fun fetch(filesDir: File): Map<String, String> {
        val resp = getBytes(MANIFEST_URL, 6000)
        val wrapper = JSONObject(String(resp, Charsets.UTF_8))
        val sigB64 = wrapper.optString("signature", "")
        val rawB64 = wrapper.optString("signed_raw_b64", "")
        if (sigB64.isBlank() || rawB64.isBlank()) return emptyMap()
        val signedRaw = Base64.getDecoder().decode(rawB64)
        val publicKey = KeyFactory.getInstance("EC")
            .generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(PUBLIC_KEY_SPKI)))
        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(publicKey)
        verifier.update(signedRaw)
        if (!verifier.verify(Base64.getDecoder().decode(sigB64))) return emptyMap()

        val manifest = JSONObject(String(signedRaw, Charsets.UTF_8))
        if (!manifest.optBoolean("fallback_enabled", false)) return emptyMap()
        if (compareVersion(manifest.optString("min_client_version", "9.9.9"), CLIENT_VERSION) > 0) return emptyMap()
        val version = manifest.optString("version", "")
        val base = wrapper.optString("public_base", "")
        if (version.isBlank() || !base.startsWith("https://")) return emptyMap()

        val files = manifest.optJSONArray("files") ?: return emptyMap()
        val targetDir = File(filesDir, "ui-cache/$version")
        if (!targetDir.exists() && !targetDir.mkdirs()) return emptyMap()
        val result = LinkedHashMap<String, String>()
        for (i in 0 until files.length()) {
            val item = files.getJSONObject(i)
            val name = item.optString("path", "")
            val want = item.optString("sha256", "")
            if (!name.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$")) || want.length != 64) return emptyMap()
            val bytes = getBytes(base + version + "/" + name, 8000)
            val got = hex(MessageDigest.getInstance("SHA-256").digest(bytes))
            if (!got.equals(want, ignoreCase = true)) return emptyMap()
            val tmp = File(targetDir, name + ".tmp")
            val dst = File(targetDir, name)
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(dst)) return emptyMap()
            result[name] = String(bytes, Charsets.UTF_8)
        }
        return result
    }

    private fun getBytes(url: String, timeoutMs: Int): ByteArray {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = timeoutMs
        conn.readTimeout = timeoutMs
        conn.requestMethod = "GET"
        try {
            if (conn.responseCode != 200) throw IllegalStateException("HTTP " + conn.responseCode)
            return conn.inputStream.use { it.readBytes() }
        } finally {
            conn.disconnect()
        }
    }

    private fun hex(bytes: ByteArray): String = buildString(bytes.size * 2) {
        val chars = "0123456789abcdef"
        for (b in bytes) {
            append(chars[(b.toInt() shr 4) and 0xf])
            append(chars[b.toInt() and 0xf])
        }
    }

    /** 仅比较数字段；无法解析的版本返回 1，走保守回退。 */
    fun compareVersion(min: String, current: String): Int {
        val a = min.trim().split(".").mapNotNull { it.toIntOrNull() }
        val b = current.trim().split(".").mapNotNull { it.toIntOrNull() }
        if (a.isEmpty() || b.isEmpty() || a.size != b.size) return 1
        for (i in a.indices) if (a[i] != b[i]) return a[i].compareTo(b[i])
        return 0
    }
}
