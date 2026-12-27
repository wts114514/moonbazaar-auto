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
        const val ANDROID_VERSION = "android-v1.0.2"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    }

    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build()

    private fun cfg() = context.getSharedPreferences("mb_config", Context.MODE_PRIVATE)
    private fun devicePrefs() = context.getSharedPreferences("mb_device", Context.MODE_PRIVATE)
    private fun histPrefs() = context.getSharedPreferences("mb_history", Context.MODE_PRIVATE)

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
        put("notifyMode", "in-app")
        put("aiProvider", "cloud")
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
        cfg().all.forEach { (k, v) -> out.put(k, v) }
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
                cfg().edit().putString(key, if (raw == JSONObject.NULL) "" else raw.toString()).apply()
                if (key == "templates") onEvent("templates-updated", "{}")
                if (key == "toolbarStyle") onEvent("toolbar-style-changed", JSONObject.quote(raw.toString()))
                ok("success" to true)
            }
            "set-config-batch" -> {
                val patch = argObj(args)
                val e = cfg().edit()
                patch.keys().forEach { k -> e.putString(k, patch.get(k).toString()) }
                e.apply()
                if (patch.has("toolbarStyle")) onEvent("toolbar-style-changed", JSONObject.quote(patch.getString("toolbarStyle")))
                onEvent("templates-updated", "{}")
                ok("success" to true)
            }
            "get-device-id" -> JSONObject.quote(deviceId())
            "terms-agreed" -> { cfg().edit().putBoolean("agreedToTerms", true).apply(); ok("success" to true) }
            "is-portable" -> ok("portable" to false)
            "get-system-theme" -> ok("dark" to ((context.resources.configuration.uiMode and 0x30) == 0x20))
            "get-app-version" -> JSONObject.quote("1.0.2")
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
            "ai-providers" -> arr(listOf(JSONObject().put("id", "cloud").put("name", "云端 AI").put("defaultModel", "glm-4-flash")))
            "test-ai-custom" -> ok("ok" to aiRepo.apiKeyConfigured(), "message" to if (aiRepo.apiKeyConfigured()) "已配置私有密钥" else "使用云端默认通道")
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
                val remote = runCatching { JSONObject(body).optString("version") }.getOrDefault("")
                val has = remote.isNotBlank() && remote != ANDROID_VERSION
                ok("hasUpdate" to has, "version" to remote, "currentVersion" to ANDROID_VERSION,
                    "releaseUrl" to runCatching { JSONObject(body).optString("releaseUrl") }.getOrDefault(""),
                    "android" to true, "note" to "Android 通过官方 Release / 应用市场更新，不使用桌面 exe 自动安装")
            }
            "install-update" -> ok("success" to true, "note" to "请前往 GitHub Release android-v* 下载安装新版本")
            "legacy-scan", "legacy-cleanup", "legacy-rollback", "legacy-cleanup-status" ->
                ok("items" to JSONArray(), "note" to "Android 等价实现：安装时覆盖旧版 APK，保留应用私有数据目录，不做磁盘清理")

            // ---------------- 代理 / 窗口 / 成就 ----------------
            "check-proxy", "get-proxy-status" -> ok("proxyDetected" to false, "enabled" to false)
            "get-proxy-settings" -> ok("enabled" to false, "host" to "", "port" to 0)
            "set-proxy-settings" -> ok("success" to true, "note" to "Android 使用系统网络代理设置")
            "window-minimize", "window-maximize", "window-close", "window-is-maximized" -> ok("success" to false, "maximized" to false)
            "get-achievements" -> arr(listOf(JSONObject().put("id", "install").put("name", "已安装 MoonBazaar Helper").put("unlocked", true)))
            "unlock-achievement" -> ok("success" to true)

            // ---------------- 原生标签桥 ----------------
            "android-layout" -> ok("tablet" to (context.resources.configuration.smallestScreenWidthDp >= 600),
                "orientation" to context.resources.configuration.orientation.toString(), "version" to ANDROID_VERSION)
            "android-open-ai", "android-open-settings" -> ok("success" to true)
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
