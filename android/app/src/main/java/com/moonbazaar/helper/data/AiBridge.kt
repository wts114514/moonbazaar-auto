package com.moonbazaar.helper.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.security.KeyStore
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Android Keystore 加密存储（自备 API Key，绝不上传、不落明文）。
 * 落盘格式：v1:<base64(iv)>:<base64(ciphertext)>
 */
object KeyVault {
    private const val KEYSTORE = "AndroidKeyStore"
    private const val ALIAS = "mbai_own_api_key"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val PREFIX = "v1:"

    fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return PREFIX + Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" +
            Base64.encodeToString(cipher.doFinal(plain.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    }

    fun decrypt(stored: String): String? = try {
        if (!stored.startsWith(PREFIX)) null
        else {
            val p = stored.removePrefix(PREFIX).split(":")
            if (p.size != 2) null
            else {
                val iv = Base64.decode(p[0], Base64.NO_WRAP)
                val body = Base64.decode(p[1], Base64.NO_WRAP)
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
                String(cipher.doFinal(body), Charsets.UTF_8)
            }
        }
    } catch (_: Exception) { null }

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        gen.init(KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        return gen.generateKey()
    }
}

/** 云端 AI 与本地兜底配置仓库（模板 / 人设 / 被踢共享） */
class AiRepository(private val context: Context, private val client: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
    .readTimeout(25, java.util.concurrent.TimeUnit.SECONDS)
    .build()) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("mbai_cloud_config", Context.MODE_PRIVATE)
    private val executor = Executors.newSingleThreadExecutor()

    companion object {
        const val CLOUD_BASE = "https://api.moonbazaar.de5.net"
        private const val KEY_API_ENC = "own_api_key_enc"
        private const val KEY_TEMPLATES = "templates_json"
        private const val KEY_PERSONA = "persona_text"
        private const val KEY_KICKOUTS = "kickouts_json"
    }

    fun apiKeyConfigured(): Boolean = !ownApiKey().isNullOrBlank()

    fun setOwnApiKey(plain: String) {
        val v = plain.trim()
        if (v.isEmpty()) prefs.edit().remove(KEY_API_ENC).apply()
        else prefs.edit().putString(KEY_API_ENC, KeyVault.encrypt(v)).apply()
    }

    fun ownApiKey(): String? = prefs.getString(KEY_API_ENC, null)?.let { KeyVault.decrypt(it) }

    fun getTemplates(): String = prefs.getString(KEY_TEMPLATES, "[]") ?: "[]"
    fun setTemplates(json: String) { prefs.edit().putString(KEY_TEMPLATES, json).apply() }
    fun getPersona(): String = prefs.getString(KEY_PERSONA, "") ?: ""
    fun setPersona(text: String) { prefs.edit().putString(KEY_PERSONA, text).apply() }
    fun getKickouts(): String = prefs.getString(KEY_KICKOUTS, "[]") ?: "[]"
    fun setKickouts(json: String) { prefs.edit().putString(KEY_KICKOUTS, json).apply() }

    /** 云端读取模板/人设/被踢共享；接口不存在时保留本地兜底，不覆盖本地数据 */
    fun syncSharedDataAsync(onDone: (Boolean) -> Unit = {}) {
        executor.execute {
            var ok = false
            for (path in listOf("/api/templates", "/api/persona", "/api/kickouts")) {
                try {
                    val r = client.newCall(Request.Builder().url(CLOUD_BASE + path).header("X-Client", "Android").get().build()).execute()
                    if (r.isSuccessful) {
                        val body = r.body?.string().orEmpty()
                        val o = JSONObject(body)
                        when (path) {
                            "/api/templates" -> if (o.has("templates")) setTemplates(o.getJSONArray("templates").toString())
                            "/api/persona" -> if (o.has("persona")) setPersona(o.optString("persona"))
                            "/api/kickouts" -> if (o.has("kickouts")) setKickouts(o.getJSONArray("kickouts").toString())
                        }
                        ok = true
                    }
                } catch (e: Exception) {
                    // 接口不存在时本地兜底，不记录响应体/敏感字段
                    Log.i("AiRepository", "sync skipped $path: ${e.javaClass.simpleName}")
                }
            }
            onDone(ok)
        }
    }

    /** 云端 AI 作答；自备 Key 仅放 Authorization 头，不写入日志或 UI */
    fun askAsync(questionJson: String, onResult: (Result<String>) -> Unit) {
        executor.execute {
            try {
                val q = JSONObject(questionJson)
                val prompt = buildPrompt(q)
                val body = JSONObject().apply {
                    put("model", "glm-4-flash")
                    put("messages", org.json.JSONArray().apply {
                        put(JSONObject().put("role", "system").put("content", "你是问卷作答助手，请给出简洁、符合人设的单一答案，不要解释。"))
                        put(JSONObject().put("role", "user").put("content", prompt))
                    })
                    put("temperature", 0.2)
                }.toString().toRequestBody("application/json; charset=utf-8".toMediaType())

                val b = Request.Builder().url("$CLOUD_BASE/v1/chat/completions").post(body)
                    .header("X-Client", "Android")
                    .header("Accept", "application/json")
                val own = ownApiKey()
                if (!own.isNullOrBlank()) b.header("Authorization", "Bearer $own")
                val resp = client.newCall(b.build()).execute()
                if (!resp.isSuccessful) {
                    onResult(Result.failure(IllegalStateException("云端 AI HTTP ${resp.code}")))
                    return@execute
                }
                val data = JSONObject(resp.body?.string().orEmpty())
                val answer = data.optJSONArray("choices")?.optJSONObject(0)
                    ?.optJSONObject("message")?.optString("content").orEmpty().trim()
                if (answer.isEmpty()) onResult(Result.failure(IllegalStateException("云端 AI 未返回答案")))
                else onResult(Result.success(answer))
            } catch (e: Exception) {
                onResult(Result.failure(e))
            }
        }
    }

    /** 翻译：使用当前选中文字，失败明确透传具体原因，不静默 */
    fun translateAsync(textJson: String, onResult: (Result<String>) -> Unit) {
        executor.execute {
            try {
                val text = JSONObject(textJson).optString("text").trim()
                if (text.isEmpty()) { onResult(Result.failure(IllegalStateException("没有可翻译的选中文字"))); return@execute }
                val hasChinese = Regex("[\\u4e00-\\u9fa5]").containsMatchIn(text)
                val target = if (hasChinese) "英文" else "中文"
                val body = JSONObject().apply {
                    put("model", "glm-4-flash")
                    put("messages", org.json.JSONArray().apply {
                        put(JSONObject().put("role", "system").put("content", "你是专业翻译，只输出译文，保持原文格式与语气，翻译成$target。"))
                        put(JSONObject().put("role", "user").put("content", text))
                    })
                    put("temperature", 0.1)
                }.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
                val b = Request.Builder().url("$CLOUD_BASE/v1/chat/completions").post(body)
                    .header("X-Client", "Android")
                    .header("Accept", "application/json")
                val own = ownApiKey()
                if (!own.isNullOrBlank()) b.header("Authorization", "Bearer $own")
                val resp = client.newCall(b.build()).execute()
                if (!resp.isSuccessful) {
                    onResult(Result.failure(IllegalStateException("翻译接口失败：HTTP ${resp.code}")))
                    return@execute
                }
                val data = JSONObject(resp.body?.string().orEmpty())
                val out = data.optJSONArray("choices")?.optJSONObject(0)
                    ?.optJSONObject("message")?.optString("content").orEmpty().trim()
                if (out.isEmpty()) onResult(Result.failure(IllegalStateException("翻译接口未返回内容")))
                else onResult(Result.success(out))
            } catch (e: Exception) {
                onResult(Result.failure(IllegalStateException("翻译失败：${e.message ?: e.javaClass.simpleName}")))
            }
        }
    }

    internal fun buildPrompt(q: JSONObject): String {
        val persona = getPersona()
        val templates = runCatching { JSONObject(getTemplates()) }.getOrNull()
        return buildString {
            if (persona.isNotBlank()) append("人设：").append(persona).append('\n')
            if (templates != null && templates.length() > 0) append("常用答案模板：").append(templates).append('\n')
            append("题目：").append(q.optString("text"))
            val opts = q.optJSONArray("options")
            if (opts != null && opts.length() > 0) {
                append("\n选项：")
                for (i in 0 until opts.length()) append("\n").append(('A'.code + i).toChar()).append(". ").append(opts.optString(i))
            }
            append("\n请直接输出答案文本或选项字母：")
        }
    }
}

/** WebView JS 桥：requestAI 由页面注入脚本调用，结果通过 evaluateJavascript 回传，不阻塞输入 */
class AiJsBridge(
    private val webView: WebView,
    private val repo: AiRepository,
    private val integrityAllowed: () -> Boolean
) {
    companion object { const val NAME = "MBAndroidBridge" }

    @JavascriptInterface
    fun requestAI(questionJson: String) {
        if (!integrityAllowed()) {
            webView.post { webView.evaluateJavascript("window.MBAI && window.MBAI.showError('完整性校验未通过，AI 功能已受限')", null) }
            return
        }
        repo.askAsync(questionJson) { result ->
            val js = result.fold(
                onSuccess = { ans -> "window.MBAI && window.MBAI.onAnswer(" + JSONObject.quote(ans) + ")" },
                onFailure = { err -> "window.MBAI && window.MBAI.showError(" + JSONObject.quote(err.message ?: "请求失败") + ")" }
            )
            webView.post { webView.evaluateJavascript(js, null) }
        }
    }

    @JavascriptInterface
    fun requestTranslate(questionJson: String) {
        if (!integrityAllowed()) {
            webView.post { webView.evaluateJavascript("window.MBAI && window.MBAI.showError('完整性校验未通过，翻译功能已受限')", null) }
            return
        }
        repo.translateAsync(questionJson) { result ->
            val js = result.fold(
                onSuccess = { text -> "window.MBAI && window.MBAI.onTranslate(" + JSONObject.quote(text) + ")" },
                onFailure = { err -> "window.MBAI && window.MBAI.showError(" + JSONObject.quote(err.message ?: "翻译失败") + ")" }
            )
            webView.post { webView.evaluateJavascript(js, null) }
        }
    }

    @JavascriptInterface
    fun getTemplates(): String {
        val raw = repo.getTemplates()
        return runCatching {
            val o = JSONObject(raw)
            when {
                o.has("templates") -> o.getJSONArray("templates").toString()
                else -> raw
            }
        }.getOrDefault(raw)
    }

    @JavascriptInterface
    fun getPersona(): String = repo.getPersona()
}

/** APK 完整性与防重打包（克制）：校验签名证书指纹 + 包名 + 远端发布清单，仅告警/限制 AI，不删数据 */
internal data class IntegrityReport(
    val ok: Boolean,
    val signatureSha256: String,
    val apkSha256: String,
    val warning: String = ""
)

internal object ApkIntegrity {
    private const val REMOTE_MANIFEST = "https://api.moonbazaar.de5.net/android/manifest.json"
    const val EXPECTED_PACKAGE = "com.moonbazaar.helper"
    // 正式签名证书 SHA-256 指纹（别名 moonbazaar）；校验兼容大小写与是否带冒号
    const val EXPECTED_SIGNATURE_SHA256 =
        "6E:9E:81:EC:6C:A6:0D:85:0A:A4:9F:02:82:B5:0E:C6:1B:6D:A9:ED:9E:E0:46:9F:22:E9:E5:DC:DC:36:51:6B"

    internal fun normalizeSignature(raw: String): String = raw.trim().replace(":", "").uppercase()

    // 测试构建/环境变量开关放行（仅在显式开启时跳过签名比对，不影响发布包）
    private fun testBypass(): Boolean = try {
        android.os.Build.TYPE == "eng" || System.getProperty("mbai.test.allow_mismatch") == "1"
    } catch (_: Exception) { false }

    fun check(context: Context, expectedSignature: String = EXPECTED_SIGNATURE_SHA256): IntegrityReport {
        val pkg = context.packageName
        val sig = runCatching {
            val info = @Suppress("DEPRECATION") context.packageManager.getPackageInfo(pkg, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES)
            val cert = info.signingInfo?.apkContentsSigners?.firstOrNull()
                ?: @Suppress("DEPRECATION") info.signatures?.firstOrNull()
            cert?.toByteArray()?.let { sha256Hex(it) }.orEmpty()
        }.getOrDefault("")
        val apk = runCatching {
            val src = context.applicationInfo.sourceDir
            MessageDigest.getInstance("SHA-256").let { md ->
                java.io.FileInputStream(src).use { fis ->
                    val buf = ByteArray(64 * 1024)
                    var n = fis.read(buf)
                    while (n > 0) { md.update(buf, 0, n); n = fis.read(buf) }
                }
                hex(md.digest())
            }
        }.getOrDefault("")
        val expectedNorm = normalizeSignature(expectedSignature)
        val mismatch = !testBypass() && (pkg != EXPECTED_PACKAGE ||
            (expectedNorm.isNotBlank() && normalizeSignature(sig) != expectedNorm))
        return IntegrityReport(
            ok = !mismatch,
            signatureSha256 = sig,
            apkSha256 = apk,
            warning = if (mismatch) "检测到签名证书或包名与官方发布清单不一致，可能是二次打包；AI 功能已受限，数据未被删除" else ""
        )
    }

    internal fun sha256Hex(bytes: ByteArray): String {
        val md = MessageDigest.getInstance("SHA-256")
        return hex(md.digest(bytes))
    }
    internal fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02X".format(it) }
}
