package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.webkit.CookieManager
import com.moonbazaar.helper.data.AiRepository
import com.moonbazaar.helper.data.AndroidHeartbeat
import com.moonbazaar.helper.data.ApkIntegrity
import com.moonbazaar.helper.data.AppConfig
import com.moonbazaar.helper.data.MailHelper
import com.moonbazaar.helper.data.Session
import com.moonbazaar.helper.data.SiteApi
import com.moonbazaar.helper.data.SiteCookie
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 完整性状态对外快照，避免公开构造函数暴露 internal 类型。 */
data class MbIntegrityState(
    val ok: Boolean, val signatureSha256: String, val apkSha256: String, val warning: String = ""
)

/** 桌面端 window.api 全部 IPC 通道的 Android 原生实现：配置、AI、模板、账号、站点、邮件、共享、完整性、更新。 */
class MbApiDispatcher(
    private val context: Context,
    private val aiRepo: AiRepository,
    private val integrityProvider: () -> MbIntegrityState,
    private val onEvent: (String, String) -> Unit
) {
    companion object {
        const val CLOUD_BASE = "https://api.moonbazaar.de5.net"
        const val ANDROID_VERSION = "android-v1.0.10"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
        private const val MANIFEST_PUBLIC_KEY =
            "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEeUD5F2SsjZbEAeMOqOVQ40dpHAM+borrxVZ/OADm3ly93dvG7S72wUAC3YrxVmwDZixLZaV9pQa71UGVluuyPw=="
    }

    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build()

    private data class HttpResult(val code: Int, val bytes: ByteArray)

    private val downloads by lazy { MbDownloads(context) }
    private val extensions by lazy { MbExtensions(context) }

    private fun cfg() = context.getSharedPreferences("mb_config", Context.MODE_PRIVATE)
    private fun devicePrefs() = context.getSharedPreferences("mb_device", Context.MODE_PRIVATE)
    private fun histPrefs() = context.getSharedPreferences("mb_history", Context.MODE_PRIVATE)
    private fun proPrefs() = context.getSharedPreferences("mb_pro", Context.MODE_PRIVATE)
    private fun profilesPrefs() = context.getSharedPreferences("mb_profiles", Context.MODE_PRIVATE)

    private fun httpCall(
        method: String,
        path: String,
        body: JSONObject? = null,
        headers: Map<String, String> = emptyMap()
    ): HttpResult {
        val b = Request.Builder().url(CLOUD_BASE + path)
            .header("X-Client", "Android")
            .header("Accept", "application/json")
        headers.forEach { (k, v) -> if (v.isNotBlank()) b.header(k, v) }
        if (method == "POST") b.post((body ?: JSONObject()).toString().toRequestBody(JSON_MEDIA)) else b.get()
        http.newCall(b.build()).execute().use { r ->
            return HttpResult(r.code, r.body?.bytes() ?: ByteArray(0))
        }
    }

    private fun parseObj(bytes: ByteArray): JSONObject =
        runCatching { JSONObject(String(bytes, Charsets.UTF_8)) }.getOrDefault(JSONObject())

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    /**
     * 校验服务端清单 ECDSA P-256 签名（signed_raw_b64 为被签名原文）。
     * 统一走 [MbEcdsaVerifier]：兼容标准 / URL-safe(base64url) 有无填充、DER / P1363 签名、SPKI / raw 公钥。
     * 空字符串表示通过，否则返回失败原因（用于错误提示，不泄露密钥材料）。
     */
    private fun manifestVerifyReason(json: JSONObject): String {
        val sigB64 = json.optString("signature", "")
        val rawB64 = json.optString("signed_raw_b64", "")
        if (sigB64.isBlank() || rawB64.isBlank()) return "SIGNATURE_MISSING"
        val raw = MbEcdsaVerifier.decodeBase64Flexible(rawB64) ?: return "SIGNED_RAW_MALFORMED"
        val r = MbEcdsaVerifier.verifyDetail(MANIFEST_PUBLIC_KEY, raw, sigB64)
        return if (r.ok) "" else r.reason
    }

    private fun verifyManifest(json: JSONObject): Boolean = manifestVerifyReason(json).isEmpty()

    private fun proToken(): String {
        val p = proPrefs()
        val tok = p.getString("token", "") ?: ""
        val expAt = p.getLong("tokenExpAt", 0L)
        return if (tok.isNotBlank() && System.currentTimeMillis() < expAt) tok else ""
    }

    private fun localProState(): JSONObject {
        val cached = proPrefs().getString("last", "") ?: ""
        val fromCache = runCatching { JSONObject(cached) }.getOrNull()
        if (fromCache != null && fromCache.has("activated")) return fromCache
        return JSONObject().put("activated", cfg().getBoolean("isPremium", false))
            .put("isPro", cfg().getBoolean("isPremium", false))
            .put("level", cfg().getString("premiumLevel", "free") ?: "free")
            .put("permissions", JSONObject()).put("token", "")
    }

    private fun saveProState(data: JSONObject) {
        val expSec = data.optLong("exp", 0L)
        val expAt = if (expSec > 0) (expSec - 30L) * 1000L else System.currentTimeMillis() + 240_000L
        proPrefs().edit()
            .putString("token", data.optString("token", ""))
            .putLong("tokenExpAt", expAt)
            .putString("permissions", data.optJSONObject("permissions")?.toString() ?: "{}")
            .putString("last", data.toString())
            .apply()
        val isPro = data.optBoolean("isPro") || data.optBoolean("activated")
        cfg().edit().putBoolean("isPremium", isPro)
            .putString("premiumLevel", data.optString("level", if (isPro) "pro" else "")).apply()
    }

    private fun proPerm(name: String): Boolean {
        val perms = runCatching { JSONObject(proPrefs().getString("permissions", "{}") ?: "{}") }.getOrDefault(JSONObject())
        return perms.optBoolean(name, false)
    }

    private fun loadProfiles(): JSONArray {
        val raw = profilesPrefs().getString("items", "") ?: ""
        val parsed = runCatching { JSONArray(raw) }.getOrNull()
        if (parsed != null && parsed.length() > 0) return parsed
        return JSONArray().put(JSONObject().put("id", "default").put("name", "默认 Profile")
            .put("partition", "persist:default").put("note", "Keystore 加密会话 · 当前账号"))
    }

    private fun extensionsInstallZip(p: JSONObject): String {
        return try {
            val bytes = Base64.decode(p.optString("base64"), Base64.DEFAULT)
            val opts = JSONObject().put("source", p.optString("source", "local-zip"))
            val rec = extensions.installFromBytes(bytes, opts)
            onEvent("extensions-changed", "{}")
            ok("ok" to true, "extension" to rec)
        } catch (e: Exception) {
            ok("ok" to false, "error" to (e.message ?: "安装失败"))
        }
    }

    private fun extensionsInstallFolder(p: JSONObject): String {
        if (!extensions.devMode()) return ok("ok" to false, "error" to "请先开启开发者模式后再从本地文件夹安装")
        return try {
            val rec = extensions.installFromFolder(p.optString("folder").trim(), true)
            onEvent("extensions-changed", "{}")
            ok("ok" to true, "extension" to rec)
        } catch (e: Exception) {
            ok("ok" to false, "error" to (e.message ?: "安装失败"))
        }
    }

    private fun storeDownloadInstall(p: JSONObject): String {
        val id = p.optString("id")
        if (!Regex("^[a-z0-9-]{3,64}$").matches(id)) return ok("ok" to false, "code" to "BAD_ID", "error" to "无效扩展 ID")
        val devId = p.optString("deviceId").ifBlank { deviceId() }
        // 1) 拉取并验签商店清单
        val mRes = httpCall("GET", "/api/extensions/$id/manifest")
        if (mRes.code != 200) return ok("ok" to false, "code" to "EXT_MANIFEST_MISSING", "error" to "无法获取扩展清单（HTTP ${mRes.code}）")
        val manifest = parseObj(mRes.bytes)
        val reason = manifestVerifyReason(manifest)
        if (reason.isNotEmpty()) {
            return ok("ok" to false, "code" to "EXT_SIGNATURE_INVALID", "reason" to reason,
                "error" to "扩展清单 ECDSA 验签失败（$reason）")
        }
        val expectedSha = manifest.optString("sha256").ifBlank { p.optString("sha256") }
        // 2) 下载扩展包（PRO 扩展由服务端强制校验 license）
        val dRes = httpCall(
            "GET", "/api/extensions/$id/download?deviceId=" + Uri.encode(devId), null,
            mapOf("x-license-token" to proToken(), "x-device-id" to devId)
        )
        if (dRes.code == 403) {
            val e = parseObj(dRes.bytes)
            val code = e.optString("code", "PRO_REQUIRED")
            return ok("ok" to false, "code" to code, "status" to 403, "error" to e.optString("error", "需要 PRO 授权"))
        }
        if (dRes.code != 200) {
            val e = parseObj(dRes.bytes)
            return ok("ok" to false, "code" to e.optString("code", "EXT_DOWNLOAD_FAILED"), "error" to e.optString("error", "扩展包下载失败（HTTP ${dRes.code}）"))
        }
        // 3) 包 SHA-256 校验
        val actualSha = sha256Hex(dRes.bytes)
        if (expectedSha.isBlank() || !actualSha.equals(expectedSha, ignoreCase = true)) {
            return ok("ok" to false, "code" to "EXT_SHA_MISMATCH", "error" to "扩展包 SHA-256 校验失败")
        }
        // 4) 按 MV3 子集策略校验并安装
        return try {
            val opts = JSONObject()
                .put("id", id)
                .put("sha256", actualSha)
                .put("source", "store")
                .put("tier", manifest.optString("tier", "free"))
                .put("requiresLicense", manifest.optBoolean("requiresLicense", false))
            val rec = extensions.installFromBytes(dRes.bytes, opts)
            onEvent("extensions-changed", "{}")
            ok("ok" to true, "extension" to rec, "sha256" to actualSha)
        } catch (e: Exception) {
            ok("ok" to false, "code" to "EXT_INSTALL_FAILED", "error" to (e.message ?: "扩展安装失败"))
        }
    }

    // ---------------- 自备 API Key：15 家 OpenAI 兼容提供商（与桌面 v1.0.22 main.js 对齐） ----------------
    private fun aiProviders(): JSONArray {
        fun p(
            id: String, name: String, baseUrl: String, defaultModel: String, models: List<String>,
            keyUrl: String, region: String, free: Boolean, noAuth: Boolean = false, apiKey: String = ""
        ): JSONObject {
            val base = baseUrl.trimEnd('/')
            val endpoint = if (base.endsWith("/chat/completions")) base else "$base/chat/completions"
            return JSONObject().put("id", id).put("name", name).put("defaultModel", defaultModel)
                .put("models", JSONArray(models)).put("keyUrl", keyUrl).put("region", region)
                .put("free", free).put("noAuth", noAuth).put("apiKey", apiKey)
                .put("endpoint", endpoint).put("baseUrl", base)
        }
        return JSONArray()
            .put(p("zhipu", "智谱 GLM", "https://open.bigmodel.cn/api/paas/v4", "glm-4-flash", listOf("glm-4-flash", "glm-4-air", "glm-4-plus"), "https://open.bigmodel.cn/usercenter/apikeys", "cn", true))
            .put(p("siliconflow", "硅基流动", "https://api.siliconflow.cn/v1", "Qwen/Qwen2.5-7B-Instruct", listOf("Qwen/Qwen2.5-7B-Instruct", "Qwen/Qwen2.5-14B-Instruct", "deepseek-ai/DeepSeek-V3"), "https://cloud.siliconflow.cn/account/ak", "cn", true))
            .put(p("groq", "Groq（极速）", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile", listOf("llama-3.3-70b-versatile", "mixtral-8x7b-32768"), "https://console.groq.com/keys", "global", true))
            .put(p("deepseek", "DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat", listOf("deepseek-chat", "deepseek-reasoner"), "https://platform.deepseek.com/api_keys", "cn", false))
            .put(p("qwen", "通义千问", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-turbo", listOf("qwen-turbo", "qwen-plus", "qwen-max"), "https://dashscope.console.aliyun.com/apiKey", "cn", true))
            .put(p("moonshot", "Kimi", "https://api.moonshot.cn/v1", "moonshot-v1-8k", listOf("moonshot-v1-8k", "moonshot-v1-32k"), "https://platform.moonshot.cn/console/api-keys", "cn", false))
            .put(p("openai", "OpenAI", "https://api.openai.com/v1", "gpt-4o-mini", listOf("gpt-4o-mini", "gpt-4o"), "https://platform.openai.com/api-keys", "global", false))
            .put(p("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", "meta-llama/llama-3.1-8b-instruct:free", listOf("meta-llama/llama-3.1-8b-instruct:free", "google/gemini-flash-1.5"), "https://openrouter.ai/keys", "global", true))
            .put(p("pollinations", "Pollinations（免 Key）", "https://text.pollinations.ai/v1", "openai/gpt-6-luna", listOf("openai/gpt-6-luna"), "", "global", true, noAuth = true))
            .put(p("ollama", "Ollama（本地免 Key）", "http://localhost:11434/v1", "llama3.1", listOf("llama3.1", "qwen2.5:7b", "deepseek-r1"), "", "local", true, noAuth = true))
            .put(p("keyapiaifree", "KeyAPIAIFree", "https://api.keyapiaifree.com/v1", "free-ai", listOf("free-ai"), "", "global", true, apiKey = "free"))
            .put(p("apiaifree", "apiaifree", "https://api.apiaifree.com/v1", "free-ai", listOf("free-ai"), "", "global", true, apiKey = "free"))
            .put(p("apillmfree", "apillmfree", "https://api.apillmfree.com/v1", "free-ai", listOf("free-ai"), "", "global", true, apiKey = "free"))
            .put(p("keyaifreeapi", "KeyAIFreeAPI", "https://api.keyaifreeapi.com/v1", "free-ai", listOf("free-ai"), "", "global", true, apiKey = "free"))
            .put(p("jarvisclaw", "JarvisClaw（免 Key）", "https://api.jarvisclaw.ai/v1", "auto/free", listOf("auto/free"), "", "global", true, noAuth = true))
    }

    private fun findProvider(id: String): JSONObject? {
        val list = aiProviders()
        for (i in 0 until list.length()) {
            val o = list.optJSONObject(i) ?: continue
            if (o.optString("id") == id) return o
        }
        return null
    }

    /** 自备 Key 直连测试：返回 {content} 或 {error}，与桌面 main.js test-ai-custom 语义一致。 */
    private fun testCustomProvider(providerId: String, apiKeyIn: String, modelIn: String): String {
        val prov = findProvider(providerId) ?: return ok("error" to "未知提供商：$providerId")
        val noAuth = prov.optBoolean("noAuth", false)
        val key = prov.optString("apiKey").ifBlank { apiKeyIn.trim() }
        if (key.isBlank() && !noAuth) return ok("error" to "请输入 API Key")
        val model = modelIn.ifBlank { prov.optString("defaultModel") }
        val payload = JSONObject()
            .put("model", model)
            .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "ping，请只回复 pong")))
            .put("max_tokens", 16)
            .put("temperature", 0)
        val builder = Request.Builder().url(prov.optString("endpoint"))
            .header("Accept", "application/json")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
        if (!noAuth) builder.header("Authorization", "Bearer $key")
        return try {
            http.newCall(builder.build()).execute().use { r ->
                val text = r.body?.string().orEmpty()
                if (!r.isSuccessful) {
                    val parsed = runCatching { JSONObject(text) }.getOrNull()
                    val msg = parsed?.optJSONObject("error")?.optString("message")?.takeIf { it.isNotBlank() }
                        ?: parsed?.optString("error")?.takeIf { it.isNotBlank() } ?: ""
                    ok("error" to ("HTTP ${r.code}" + if (msg.isNotEmpty()) "：$msg" else ""))
                } else {
                    val data = runCatching { JSONObject(text) }.getOrNull()
                    val content = data?.optJSONArray("choices")?.optJSONObject(0)
                        ?.optJSONObject("message")?.optString("content").orEmpty().trim()
                    ok("content" to content, "model" to model, "provider" to providerId)
                }
            }
        } catch (e: Exception) {
            ok("error" to ("连接失败：" + (e.message ?: e.javaClass.simpleName)))
        }
    }

    /** 自备 Key 直连作答（OpenAI 兼容 /chat/completions）；任意失败返回 null，由调用方回退云端代理。 */
    private fun customAiAnswer(q: JSONObject): String? {
        val providerId = q.optString("provider").ifBlank {
            cfg().getString("aiProvider", "zhipu") ?: "zhipu"
        }
        val prov = findProvider(providerId) ?: return null
        val noAuth = prov.optBoolean("noAuth", false)
        val key = prov.optString("apiKey").ifBlank {
            q.optString("apiKey").ifBlank { aiRepo.ownApiKey().orEmpty() }
        }
        if (key.isBlank() && !noAuth) return null
        val model = q.optString("model").ifBlank { cfg().getString("aiModel", "") ?: "" }
            .ifBlank { prov.optString("defaultModel") }
        val prompt = q.optString("text").ifBlank { q.optString("prompt") }
        if (prompt.isBlank()) return null
        val system = q.optString("systemPrompt").ifBlank {
            "你是问卷作答助手，请给出简洁、符合人设的单一答案，不要解释。"
        }
        val payload = JSONObject().put("model", model)
            .put("messages", JSONArray()
                .put(JSONObject().put("role", "system").put("content", system))
                .put(JSONObject().put("role", "user").put("content", prompt)))
            .put("temperature", 0.2)
        val builder = Request.Builder().url(prov.optString("endpoint"))
            .header("Accept", "application/json")
            .post(payload.toString().toRequestBody(JSON_MEDIA))
        if (!noAuth) builder.header("Authorization", "Bearer $key")
        return runCatching {
            http.newCall(builder.build()).execute().use { r ->
                if (!r.isSuccessful) return@use null
                val data = JSONObject(r.body?.string().orEmpty())
                data.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")
                    ?.optString("content")?.trim()?.takeIf { it.isNotEmpty() }
            }
        }.getOrNull()
    }

    private fun proVerify(): String {
        return try {
            val res = httpCall("POST", "/api/license/verify", JSONObject().put("deviceId", deviceId()))
            val data = parseObj(res.bytes)
            if (res.code == 200 && data.has("activated")) {
                saveProState(data)
                data.toString()
            } else {
                val local = localProState()
                local.put("offline", true).toString()
            }
        } catch (e: Exception) {
            localProState().put("offline", true).toString()
        }
    }

    private fun proCheck(scope: String): String {
        val clean = scope.lowercase()
        if (clean !in setOf("template-sync", "cloud-sync", "adfree", "stats")) {
            return ok("ok" to false, "error" to "未知 PRO 范围: $scope")
        }
        return try {
            val res = httpCall(
                "POST", "/api/pro/$clean",
                JSONObject().put("deviceId", deviceId()).put("licenseToken", proToken())
            )
            val data = parseObj(res.bytes)
            if (res.code == 403) {
                ok("ok" to false, "status" to 403, "code" to data.optString("code", "PRO_REQUIRED"),
                    "error" to data.optString("error", "需要 PRO 授权"))
            } else if (res.code == 200) {
                data.toString()
            } else {
                ok("ok" to false, "status" to res.code, "error" to data.optString("error", "PRO 校验失败"))
            }
        } catch (e: Exception) {
            ok("ok" to false, "error" to (e.message ?: "PRO 校验请求失败"))
        }
    }

    fun deviceId(): String {
        val p = devicePrefs()
        var id = p.getString("device_id", "")
        if (id.isNullOrBlank()) {
            id = "android-" + UUID.randomUUID().toString().replace("-", "").take(16)
            p.edit().putString("device_id", id).apply()
        }
        return id
    }

    private fun defaults(): JSONObject = JSONObject().apply {
        put("language", "zh-CN")
        put("theme", "light")
        put("toolbarStyle", "float")
        put("autoOpenTabs", false)
        put("desktopUA", false)
        put("notifyMode", "in-app")
        put("aiMode", "builtin")
        put("aiProvider", "zhipu")
        put("aiModel", "glm-4-flash")
        put("persona", aiRepo.getPersona())
        put("templates", JSONArray(runCatching { JSONArray(aiRepo.getTemplates()).toString() }.getOrDefault("[]")))
        put("gcTarget", 0)
        put("autoCollect", false)
        put("banGuard", true)
        put("sound", true)
        put("proxyWarning", true)
        put("integrityCheck", true)
        put("deviceId", deviceId())
    }

    fun getConfig(): JSONObject {
        val out = defaults()
        cfg().all.forEach { (k, v) -> if (k != "aiApiKey") out.put(k, v) }
        // 自备 API Key 仅以 Keystore AES-GCM 密文落盘，读取时解密回填给设置页
        out.put("aiApiKey", aiRepo.ownApiKey() ?: "")
        return out
    }

    private fun ok(vararg pairs: Pair<String, Any?>): String = JSONObject().apply {
        pairs.forEach { (k, v) -> put(k, v ?: JSONObject.NULL) }
    }.toString()

    private fun err(message: String): String = ok("error" to message, "success" to false)

    private fun arr(items: List<*>): String = JSONArray(items).toString()

    private fun arg(args: JSONArray, i: Int, default: String = ""): String =
        runCatching { if (args.length() > i && !args.isNull(i)) args.getString(i) else default }.getOrDefault(default)

    private fun argObj(args: JSONArray, i: Int = 0): JSONObject =
        runCatching { if (args.length() > i && !args.isNull(i)) args.getJSONObject(i) else JSONObject() }
            .getOrDefault(JSONObject())

    private fun cloudGet(path: String, extraHeaders: Map<String, String> = emptyMap()): String {
        val b = Request.Builder().url(CLOUD_BASE + path).header("X-Client", "Android")
        extraHeaders.forEach { (k, v) -> b.header(k, v) }
        http.newCall(b.get().build()).execute().use { r ->
            return r.body?.string().orEmpty().ifBlank { ok("success" to r.isSuccessful) }
        }
    }

    private fun cloudPost(path: String, body: JSONObject): String {
        val req = Request.Builder().url(CLOUD_BASE + path)
            .header("X-Client", "Android")
            .header("Accept", "application/json")
            .post(body.toString().toRequestBody(JSON_MEDIA)).build()
        http.newCall(req).execute().use { r -> return r.body?.string().orEmpty().ifBlank { ok("success" to r.isSuccessful) } }
    }

    private fun addHistory(type: String, title: String, detail: String) {
        val list = JSONArray(histPrefs().getString("records", "[]") ?: "[]")
        list.put(JSONObject().put("type", type).put("title", title).put("detail", detail)
            .put("at", System.currentTimeMillis()))
        while (list.length() > 500) list.remove(0)
        histPrefs().edit().putString("records", list.toString()).apply()
    }

    /** 同步执行所有桌面 IPC 通道，返回 JSON 字符串给 JS Promise。 */
    @SuppressLint("SwitchIntDef")
    fun invoke(channel: String, argsJson: String): String = runCatching {
        val args = runCatching { JSONArray(argsJson) }.getOrDefault(JSONArray())
        when (channel) {
            // ---------------- 配置与设备 ----------------
            "get-config" -> getConfig().toString()
            "set-config" -> {
                val key = arg(args, 0)
                if (key.isBlank()) return@runCatching err("配置键不能为空")
                val raw = runCatching { args.get(1) }.getOrDefault(JSONObject.NULL)
                val value = if (raw == JSONObject.NULL) "" else raw.toString()
                if (key == "aiApiKey") {
                    // Keystore 加密存储，明文不落盘
                    aiRepo.setOwnApiKey(value)
                    cfg().edit().remove("aiApiKey").apply()
                    return@runCatching ok("success" to true)
                }
                cfg().edit().putString(key, value).apply()
                if (key == "templates") onEvent("templates-updated", "{}")
                if (key == "toolbarStyle") onEvent("toolbar-style-changed", JSONObject.quote(value))
                ok("success" to true)
            }
            "set-config-batch" -> {
                val patch = argObj(args)
                val e = cfg().edit()
                patch.keys().forEach { k ->
                    val v = patch.get(k).toString()
                    if (k == "aiApiKey") {
                        aiRepo.setOwnApiKey(v)
                        e.remove(k)
                    } else e.putString(k, v)
                }
                e.apply()
                if (patch.has("toolbarStyle")) onEvent("toolbar-style-changed", JSONObject.quote(patch.getString("toolbarStyle")))
                onEvent("templates-updated", "{}")
                ok("success" to true)
            }
            "get-device-id" -> JSONObject.quote(deviceId())
            "terms-agreed" -> { cfg().edit().putBoolean("agreedToTerms", true).apply(); ok("success" to true) }
            "is-portable" -> ok("portable" to false)
            "get-system-theme" -> ok("dark" to ((context.resources.configuration.uiMode and 0x30) == 0x20))
            "get-app-version" -> JSONObject.quote("1.0.10")
            "get-min-version" -> JSONObject.quote("1.0.0")
            "get-language" -> JSONObject.quote(cfg().getString("language", "zh-CN") ?: "zh-CN")
            "set-language" -> { cfg().edit().putString("language", arg(args, 0, "zh-CN")).apply(); onEvent("language-changed", JSONObject.quote(arg(args, 0))); ok("success" to true) }
            "get-onboarding-status" -> ok("done" to cfg().getBoolean("onboardingDone", true))
            "set-onboarding-done" -> { cfg().edit().putBoolean("onboardingDone", true).apply(); ok("success" to true) }
            "reset-onboarding" -> { cfg().edit().putBoolean("onboardingDone", false).apply(); ok("success" to true) }
            "clear-cookies-except", "clear-cookies-for-domain" -> {
                val cm = CookieManager.getInstance()
                cm.removeAllCookie(); CookieManager.getInstance().flush()
                ok("success" to true)
            }
            "get-custom-script" -> JSONObject.quote(cfg().getString("customScript", "") ?: "")
            "set-custom-script" -> { cfg().edit().putString("customScript", arg(args, 0)).apply(); ok("success" to true) }

            // ---------------- AI / 模板 / 人设 ----------------
            "ask-ai" -> {
                val payload = argObj(args)
                val q = JSONObject(payload.toString())
                if (!q.has("text") && q.has("prompt")) q.put("text", q.getString("prompt"))
                // 自备 Key 模式：优先直连所选提供商（OpenAI 兼容 /chat/completions），失败或无 Key 回退云端代理
                if (cfg().getString("aiMode", "builtin") == "custom") {
                    val direct = customAiAnswer(q)
                    if (direct != null) return@runCatching ok("content" to direct, "success" to true, "mode" to "custom")
                }
                if (q.has("systemPrompt") && q.optString("systemPrompt").isNotBlank()) {
                    q.put("text", q.optString("systemPrompt") + "\n" + q.optString("text"))
                }
                val latch = CountDownLatch(1)
                var answer = ""
                var failure = ""
                aiRepo.askAsync(q.toString()) { res ->
                    res.fold(onSuccess = { answer = it }, onFailure = { failure = it.message ?: "AI 请求失败" })
                    latch.countDown()
                }
                latch.await(45, TimeUnit.SECONDS)
                if (answer.isNotBlank()) ok("content" to answer, "success" to true) else err(failure.ifBlank { "AI 未返回内容" })
            }
            "ai-usage" -> ok("used" to cfg().getInt("aiUsed", 0), "limit" to 0)
            "ai-providers" -> ok("providers" to aiProviders())
            "test-ai-custom" -> {
                val p = argObj(args)
                testCustomProvider(p.optString("provider"), p.optString("apiKey"), p.optString("model"))
            }
            "activate-license" -> {
                val code = arg(args, 0).trim().uppercase()
                if (code.isBlank()) err("卡密不能为空") else {
                    val resp = cloudPost("/api/activate", JSONObject().put("code", code).put("deviceId", deviceId()))
                    val data = runCatching { JSONObject(resp) }.getOrDefault(JSONObject())
                    if (data.optBoolean("success")) {
                        val level = data.optString("level", "pro")
                        val rank = mapOf("try" to 0, "theme" to 1, "echo" to 1, "pro" to 2, "king" to 3)
                        val cur = cfg().getString("premiumLevel", "")
                        if ((rank[level] ?: 0) >= (rank[cur] ?: -1)) {
                            cfg().edit().putBoolean("isPremium", true).putString("premiumLevel", level).apply()
                        }
                        addHistory("activate", "激活 PRO", "等级: " + level)
                    }
                    resp
                }
            }
            "check-license" -> {
                val localPremium = cfg().getBoolean("isPremium", false)
                val localLevel = cfg().getString("premiumLevel", "")
                val resp = cloudPost("/api/check", JSONObject().put("deviceId", deviceId()))
                val data = runCatching { JSONObject(resp) }.getOrDefault(JSONObject())
                if (data.optBoolean("activated")) {
                    val lvl = data.optString("level", localLevel)
                    cfg().edit().putBoolean("isPremium", true).putString("premiumLevel", lvl).apply()
                    ok("activated" to true, "level" to lvl)
                } else if (localPremium) ok("activated" to true, "level" to localLevel, "offline" to true)
                else ok("activated" to false)
            }
            "get-templates" -> aiRepo.getTemplates()
            "set-templates" -> {
                val raw = args.optJSONArray(0)?.toString() ?: arg(args, 0, "[]")
                aiRepo.setTemplates(raw)
                cfg().edit().putString("templates", raw).apply()
                onEvent("templates-updated", "{}")
                ok("success" to true)
            }

            // ---------------- 被踢记录 / 问卷答案共享 / 回声洞 ----------------
            "upload-kickout" -> { val p = argObj(args); addHistory("kickout", "被踢位置已上传", p.optString("surveyCode")); cloudPost("/api/survey/kickout", p.put("deviceId", deviceId())) }
            "lookup-kickouts" -> cloudGet("/api/survey/kickout-list?code=${Uri.encode(arg(args, 0))}")
            "kickout-stats" -> cloudGet("/api/survey/kickout-stats?code=${Uri.encode(arg(args, 0))}")
            "kickout-stats-batch" -> cloudPost("/api/survey/stats-batch", JSONObject().put("codes", args.optJSONArray(0) ?: JSONArray()))
            "upload-survey" -> { val p = argObj(args); addHistory("survey", "问卷答案已上传", p.optString("surveyCode")); cloudPost("/api/survey/upload", p.put("deviceId", deviceId())) }
            "lookup-surveys" -> cloudGet("/api/survey/lookup?code=${Uri.encode(arg(args, 0))}")
            "upload-attention" -> { val p = argObj(args); addHistory("attention", "注意力题已上传", p.optString("question")); cloudPost("/api/attention/upload", p.put("deviceId", deviceId())) }
            "lookup-attention" -> cloudGet("/api/attention/lookup?q=${Uri.encode(arg(args, 0))}")
            "upvote" -> cloudPost("/api/like", argObj(args))
            "report" -> { val p = argObj(args); addHistory("report", "已提交举报", p.optString("targetType")); cloudPost("/api/report", p.put("deviceId", deviceId())) }
            "echo-list" -> cloudGet("/api/echo/list?limit=50")
            "echo-post" -> { val p = argObj(args); addHistory("echo", "回声洞留言", p.optString("content")); cloudPost("/api/echo/post", p.put("deviceId", deviceId())) }
            "echo-like" -> cloudPost("/api/like", JSONObject().put("type", "echo").put("id", arg(args, 0)))
            "submit-feedback" -> cloudPost("/api/feedback", argObj(args).put("deviceId", deviceId()))

            // ---------------- GC / 通知 / 云端公告 ----------------
            "check-gc" -> cloudGet("/api/gc/status?deviceId=${Uri.encode(deviceId())}&balance=${Uri.encode(arg(args, 0))}")
            "reset-gc-notify" -> ok("success" to true)
            "record-gc" -> cloudPost("/api/gc/record", JSONObject().put("deviceId", deviceId()).put("balance", arg(args, 0)))
            "gc-history" -> cloudGet("/api/gc/history?deviceId=${Uri.encode(deviceId())}&days=${Uri.encode(arg(args, 0, "7"))}")
            "show-notification" -> onEvent("in-app-notification", argObj(args).toString()).let { ok("success" to true) }
            "report-crash" -> cloudPost("/api/crash", argObj(args).put("deviceId", deviceId()))
            "sync-cloud-config", "retry-cloud-config" -> {
                val body = cloudGet("/api/config")
                onEvent("cloud-config-status", JSONObject().put("status", "ok").toString())
                runCatching { JSONObject(body).put("success", true).toString() }.getOrDefault(ok("success" to true, "config" to body))
            }
            "get-cloud-config-status" -> ok("status" to "ok")
            "export-data" -> ok("config" to getConfig(), "templates" to JSONArray(aiRepo.getTemplates()), "history" to JSONArray(histPrefs().getString("records", "[]") ?: "[]"))
            "import-data" -> {
                val d = argObj(args).optJSONObject("config")
                if (d != null) { val e = cfg().edit(); d.keys().forEach { k -> e.putString(k, d.get(k).toString()) }; e.apply() }
                ok("success" to true)
            }
            "restore-factory" -> { cfg().edit().clear().apply(); histPrefs().edit().clear().apply(); ok("success" to true) }

            // ---------------- 历史 / 标签页 ----------------
            "history-list" -> histPrefs().getString("records", "[]") ?: "[]"
            "history-clear" -> { histPrefs().edit().putString("records", "[]").apply(); ok("success" to true) }
            "record-page-visit" -> {
                val p = argObj(args)
                addHistory("visit", p.optString("title", "访问网页"), p.optString("url"))
                ok("success" to true)
            }
            "save-open-tabs" -> { cfg().edit().putString("openTabs", args.optJSONArray(0)?.toString() ?: "[]").apply(); ok("success" to true) }
            "get-open-tabs" -> cfg().getString("openTabs", "[]") ?: "[]"
            "close-check-response" -> ok("success" to true)
            "open-external" -> {
                val u = arg(args, 0)
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                ok("success" to true)
            }
            "open-mailto" -> {
                val p = argObj(args)
                val to = p.optString("to")
                val uri = Uri.parse("mailto:$to").buildUpon()
                    .appendQueryParameter("subject", p.optString("subject"))
                    .appendQueryParameter("body", p.optString("body")).build()
                runCatching { context.startActivity(Intent(Intent.ACTION_SENDTO, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                ok("success" to true)
            }

            // ---------------- 标准邮箱 IMAP/POP3/Exchange ----------------
            "mail-save-account" -> {
                val p = argObj(args)
                val acct = MailHelper.save(context, p.optString("protocol", "IMAP"), p.optString("host"),
                    p.optString("port", "993").toIntOrNull() ?: 993, p.optString("user"), p.optString("email"),
                    p.optBoolean("ssl", true), p.optString("password"))
                ok("success" to true, "account" to JSONObject().put("id", acct.id).put("protocol", acct.protocol)
                    .put("email", acct.email).put("host", acct.host).put("port", acct.port))
            }
            "mail-list-accounts" -> arr(MailHelper.list(context).map {
                JSONObject().put("id", it.id).put("protocol", it.protocol).put("email", it.email)
                    .put("host", it.host).put("port", it.port).put("user", it.user).put("ssl", it.ssl)
            })
            "mail-delete-account" -> { MailHelper.delete(context, arg(args, 0)); ok("success" to true) }
            "mail-test-connection", "mail-fetch-inbox" -> {
                val id = arg(args, 0)
                val limit = runCatching { args.optJSONObject(1)?.optInt("limit", 20) ?: 20 }.getOrDefault(20)
                val latch = CountDownLatch(1)
                var messages: List<*> = emptyList<Any>()
                var failure = ""
                MailHelper.fetchAsync(context, id, limit) { res ->
                    res.fold(onSuccess = { messages = it.map { m ->
                        JSONObject().put("from", m.from).put("subject", m.subject)
                            .put("body", m.preview).put("preview", m.preview).put("date", m.date)
                    } }, onFailure = { failure = it.message ?: "邮箱连接失败" })
                    latch.countDown()
                }
                latch.await(25, TimeUnit.SECONDS)
                if (failure.isBlank()) ok("success" to true, "messages" to messages, "accounts" to MailHelper.list(context).map { it.safeSummary() })
                else err(failure)
            }

            // ---------------- 多账号 / 封禁检测 / 站点数据面板 ----------------
            "accounts-list" -> {
                val list = JSONArray()
                Session.accounts.value.forEach { a ->
                    val cookies = a.cookies.ifBlank { currentCookies() }
                    val home = runCatching { SiteApi.home(cookies).first }.getOrNull()
                    val banObj = if (home?.banned == true)
                        JSONObject().put("reason", home.banReason).put("date", home.banDate) else JSONObject.NULL
                    list.put(JSONObject()
                        .put("key", a.key).put("uid", a.uid).put("username", a.username)
                        .put("displayName", a.displayName)
                        .put("isCurrent", a.key == Session.currentKey.value)
                        .put("platform", "Android").put("ban", banObj)
                        .put("cookies", ""))
                }
                ok("ok" to true, "accounts" to list, "currentKey" to Session.currentKey.value,
                    "encryption" to true, "platform" to "Android")
            }
            "accounts-capture" -> {
                val acct = SiteCookie.raw()?.let { Session.addSiteAccount(it) }
                if (acct != null) ok("ok" to true, "key" to acct.key) else err("未检测到官网登录 Cookie，请先在内置浏览器登录")
            }
            "accounts-select" -> { Session.selectByKey(arg(args, 0)); ok("ok" to true) }
            "accounts-remove" -> { Session.removeByKey(arg(args, 0)); ok("ok" to true) }
            "account-ban-check" -> {
                val home = runCatching { SiteApi.home(currentCookies()).first }.getOrNull()
                val banned = home?.banned == true
                ok("ok" to true, "banned" to banned,
                    "ban" to if (banned) JSONObject().put("reason", home!!.banReason).put("date", home.banDate) else JSONObject.NULL)
            }
            "site-dashboard" -> {
                val cookies = currentCookies()
                val home = SiteApi.home(cookies).first
                val tx = SiteApi.transactions(cookies, 20, 0).first
                val ref = SiteApi.referral(cookies).first
                val wd = SiteApi.withdrawOverview(cookies).first
                val room = SiteApi.lotteryRoom(cookies).first
                val data = JSONObject()
                    .put("home", home?.let { JSONObject().put("uid", it.uid).put("username", it.username)
                        .put("emailMasked", it.emailMasked).put("balanceGc", it.balanceGc)
                        .put("countryCode", it.countryCode).put("banned", it.banned)
                        .put("banReason", it.banReason).put("banDate", it.banDate) } ?: JSONObject())
                    .put("transactions", tx?.let { txJson(it) } ?: JSONObject())
                    .put("referral", ref?.let { JSONObject().put("uidLink", it.uidLink)
                        .put("customCode", it.customCode).put("customLink", it.customLink)
                        .put("items", JSONArray(it.items.map { i -> JSONObject().put("username", i.username)
                            .put("createdAt", i.createdAt).put("totalEarned", i.totalEarned) })) } ?: JSONObject())
                    .put("withdraw", wd?.let { JSONObject().put("balanceGc", it.balanceGc)
                        .put("methods", JSONArray(it.methods.map { m -> JSONObject().put("id", m.id).put("name", m.name) })) } ?: JSONObject())
                    .put("room", room?.let { JSONObject().put("entryCost", it.entryCost).put("maxPlayers", it.maxPlayers)
                        .put("currentPlayers", it.currentPlayers).put("alreadyJoined", it.alreadyJoined)
                        .put("prizeGc", it.prizeGc) } ?: JSONObject())
                    .put("errors", JSONObject())
                ok("ok" to true, "data" to data, "needsWebview" to (home == null))
            }
            "site-transactions" -> {
                val limit = runCatching { args.optInt(0, 20) }.getOrDefault(20)
                val offset = runCatching { args.optInt(1, 0) }.getOrDefault(0)
                val page = SiteApi.transactions(currentCookies(), limit, offset).first
                ok("ok" to true, "items" to (page?.let { txJson(it).getJSONArray("rows") } ?: JSONArray()))
            }
            "game-status" -> {
                val room = SiteApi.lotteryRoom(currentCookies()).first
                ok("running" to false, "room" to (room?.let { JSONObject().put("entryCost", it.entryCost)
                    .put("currentPlayers", it.currentPlayers).put("maxPlayers", it.maxPlayers)
                    .put("alreadyJoined", it.alreadyJoined).put("prizeGc", it.prizeGc) } ?: JSONObject()))
            }
            "game-start" -> { cfg().edit().putBoolean("autoSpin", true).apply(); ok("running" to true, "note" to "Android 不提供后台自动抽奖，已默认关闭；可手动参与游戏大厅") }
            "game-stop", "game-spin-once", "game-clear-log", "game-export-log" -> ok("success" to true, "running" to false)

            // ---------------- 完整性 / 反破解 / 更新 ----------------
            "integrity-status" -> {
                val r = integrityProvider()
                ok("ok" to r.ok, "signatureSha256" to r.signatureSha256, "apkSha256" to r.apkSha256,
                    "warning" to r.warning, "expected" to ApkIntegrity.EXPECTED_SIGNATURE_SHA256)
            }
            "integrity-recheck" -> {
                val r = ApkIntegrity.check(context)
                ok("ok" to r.ok, "signatureSha256" to r.signatureSha256, "warning" to r.warning)
            }
            "integrity-restore", "integrity-export-log" -> ok("success" to true, "note" to "Android 等价：完整性校验随 APK 签名固定，无需桌面 asar 还原")
            "check-update", "retry-update" -> {
                val body = cloudGet("/api/android/version")
                val obj = runCatching { JSONObject(body) }.getOrDefault(JSONObject())
                val remote = obj.optString("version")
                val has = remote.isNotBlank() && remote != ANDROID_VERSION
                val releaseUrl = obj.optString("releaseUrl")
                val panUrl = obj.optString("panDownloadUrl")
                val githubDownload = obj.optString("githubDownloadUrl")
                val preferred = panUrl.ifBlank { githubDownload.ifBlank { releaseUrl } }
                // 国内网盘直链优先，GitHub Release 作为备用；旧字段 releaseUrl/hasUpdate 保持兼容
                ok("hasUpdate" to has, "version" to remote, "currentVersion" to ANDROID_VERSION,
                    "releaseUrl" to releaseUrl, "panDownloadUrl" to panUrl,
                    "githubDownloadUrl" to githubDownload,
                    "downloadUrl" to preferred, "proxyUrl" to preferred, "githubUrl" to releaseUrl,
                    "manual" to has, "latest" to !has,
                    "android" to true, "note" to "Android 应用内更新优先使用网盘直链，GitHub Release 备用")
            }
            "install-update" -> ok("success" to true, "note" to "请通过网盘直链或 GitHub Release android-v* 下载安装新版本")
            "legacy-scan", "legacy-cleanup", "legacy-rollback", "legacy-cleanup-status" ->
                ok("items" to JSONArray(), "note" to "Android 等价实现：安装时覆盖旧版 APK，保留应用私有数据目录，不做磁盘清理")

            // ---------------- 代理 / 窗口 / 成就 ----------------
            "check-proxy", "get-proxy-status" -> ok("proxyDetected" to false, "enabled" to false)
            "get-proxy-settings" -> ok("enabled" to false, "host" to "", "port" to 0)
            "set-proxy-settings" -> ok("success" to true, "note" to "Android 使用系统网络代理设置")
            "window-minimize", "window-maximize", "window-close", "window-is-maximized" -> ok("success" to false, "maximized" to false)
            "get-achievements" -> arr(listOf(JSONObject().put("id", "install").put("name", "已安装 MoonBazaar Helper").put("unlocked", true)))
            "unlock-achievement" -> ok("success" to true)

            // ---------------- v1.0.22 浏览器能力：书签 / 下载 / 扩展 / 商店 / PRO / Profile ----------------
            "bookmarks-get" -> MbBookmarks.list(context).toString()
            "bookmarks-add" -> {
                val p = argObj(args)
                val url = p.optString("url").trim()
                if (!url.startsWith("http://", true) && !url.startsWith("https://", true)) err("仅支持 http/https 书签")
                else {
                    val rec = MbBookmarks.add(context, p.optString("title"), url)
                    ok("ok" to true, "bookmark" to rec)
                }
            }
            "bookmarks-remove" -> { MbBookmarks.remove(context, arg(args, 0)); ok("success" to true) }
            "downloads-list" -> downloads.list().toString()
            "downloads-dir" -> ok("dir" to downloads.dirPath())
            "downloads-open" -> downloads.open(arg(args, 0)).toString()
            "downloads-delete" -> downloads.delete(arg(args, 0)).toString()
            "downloads-resume" -> downloads.resume(arg(args, 0)).toString()
            "extensions-list" -> extensions.list().toString()
            "extensions-dev-mode" -> extensions.devMode().toString()
            "extensions-set-dev-mode" -> {
                val on = runCatching { args.getBoolean(0) }.getOrDefault(arg(args, 0) == "true")
                ok("success" to true, "devMode" to extensions.setDevMode(on))
            }
            "extensions-inspect-zip" -> extensions.inspectZip(argObj(args).optString("base64")).toString()
            "extensions-install-zip" -> extensionsInstallZip(argObj(args))
            "extensions-install-folder" -> extensionsInstallFolder(argObj(args))
            "extensions-toggle" -> {
                val p = argObj(args)
                val rec = extensions.setEnabled(p.optString("id"), p.optBoolean("enabled", true))
                if (rec == null) ok("ok" to false, "error" to "扩展不存在")
                else { onEvent("extensions-changed", "{}"); ok("ok" to true, "enabled" to rec.optBoolean("enabled", true)) }
            }
            "extensions-uninstall" -> {
                val removed = extensions.uninstall(arg(args, 0))
                if (removed) onEvent("extensions-changed", "{}")
                ok("ok" to removed)
            }
            "extensions-permissions" -> extensions.permissions(arg(args, 0))?.toString() ?: err("扩展不存在")
            "extensions-import-crx" -> ok("ok" to false, "code" to "CRX_UNSUPPORTED",
                "error" to "Android WebView 不支持 CRX 扩展导入，请使用 ZIP / 本地文件夹（MV3 子集）或扩展商店")
            "store-list" -> {
                val res = httpCall("GET", "/api/extensions/list")
                val data = parseObj(res.bytes)
                if (res.code == 200 && data.has("extensions")) data.toString()
                else ok("ok" to false, "error" to data.optString("error", "商店暂不可用（HTTP ${res.code}）"))
            }
            "store-manifest" -> {
                val id = arg(args, 0)
                if (!Regex("^[a-z0-9-]{3,64}$").matches(id)) err("无效扩展 ID")
                else {
                    val res = httpCall("GET", "/api/extensions/$id/manifest")
                    val data = parseObj(res.bytes)
                    val reason = if (res.code == 200) manifestVerifyReason(data) else ""
                    if (res.code != 200) ok("ok" to false, "error" to data.optString("error", "无法获取扩展清单（HTTP ${res.code}）"))
                    else if (reason.isNotEmpty()) ok("ok" to false, "code" to "EXT_SIGNATURE_INVALID", "reason" to reason,
                        "error" to "扩展清单 ECDSA 验签失败（$reason）")
                    else data.put("verified", true).toString()
                }
            }
            "store-download-install" -> storeDownloadInstall(argObj(args))
            "pro-verify" -> proVerify()
            "pro-check" -> proCheck(arg(args, 0, "stats"))
            "browser-profiles" -> loadProfiles().toString()
            "browser-profile-create" -> {
                if (!proPerm("multiProfile")) {
                    ok("ok" to false, "code" to "PRO_REQUIRED", "error" to "多 Profile 为 PRO 功能，请先激活 PRO 授权")
                } else {
                    val p = argObj(args)
                    val name = p.optString("name").trim().ifBlank { "Profile " + (loadProfiles().length() + 1) }
                    val id = "p-" + UUID.randomUUID().toString().replace("-", "").take(10)
                    val list = loadProfiles()
                    if (list.length() >= 12) ok("ok" to false, "error" to "Profile 数量已达上限（12）")
                    else {
                        val rec = JSONObject().put("id", id).put("name", name.take(40))
                            .put("partition", "persist:profile-$id").put("note", "独立 Cookie 隔离槽 · Keystore 会话隔离")
                        list.put(rec)
                        profilesPrefs().edit().putString("items", list.toString()).apply()
                        ok("ok" to true, "profile" to rec)
                    }
                }
            }

            // ---------------- 原生标签桥 ----------------
            "feature-votes" -> {
                val dev = arg(args, 0).ifBlank { deviceId() }
                cloudGet("/api/feature-votes?deviceId=" + Uri.encode(dev))
            }
            "feature-vote" -> {
                val p = argObj(args)
                val id = p.optString("id")
                if (id.isBlank()) err("缺少建议 ID")
                else cloudPost(
                    "/api/feature-votes/" + Uri.encode(id) + "/vote",
                    JSONObject().put("deviceId", p.optString("deviceId").ifBlank { deviceId() })
                )
            }
            "feature-vote-submit" -> {
                val p = argObj(args)
                cloudPost(
                    "/api/feature-votes/submit",
                    p.put("deviceId", p.optString("deviceId").ifBlank { deviceId() })
                )
            }
            "android-layout" -> ok("tablet" to (context.resources.configuration.smallestScreenWidthDp >= 600),
                "orientation" to context.resources.configuration.orientation.toString(), "version" to ANDROID_VERSION)
            "android-open-ai", "android-open-settings", "android-toast" -> ok("success" to true)
            "webview-eval", "webview-action", "android-register-webview", "android-unregister-webview",
            "android-webview-load", "android-set-active-webview" -> ok("success" to true)

            else -> ok("success" to false, "error" to "未知通道: $channel")
        }
    }.getOrElse { err(it.message ?: "原生调用异常") }

    /** 心跳：保持与桌面一致的 Android 客户端识别统计。 */
    fun heartbeat() {
        AndroidHeartbeat.runOnce(context, deviceId())
    }
}

private fun currentCookies(): String = Session.currentAccount?.cookies
    ?.takeIf { it.isNotBlank() } ?: SiteCookie.raw().orEmpty()

private fun txJson(page: SiteApi.TxPage): JSONObject = JSONObject()
    .put("total", page.total)
    .put("rows", JSONArray(page.rows.map { r ->
        JSONObject().put("createdAt", r.createdAt).put("typeName", r.typeName)
            .put("description", r.description).put("amount", r.amount).put("gain", r.gain)
    }))
    .put("items", JSONArray(page.rows.map { r ->
        JSONObject().put("createdAt", r.createdAt).put("typeName", r.typeName)
            .put("description", r.description).put("amount", r.amount).put("gain", r.gain)
    }))
