package com.moonbazaar.helper.ui

import android.net.Uri

/** 问卷子资源域名重写与拦截纯函数（供标签 WebView 与单元测试共用）。 */
private const val RECAPTCHA_FROM = "google.com/recaptcha"
private const val RECAPTCHA_TO = "recaptcha.net/recaptcha"
private const val AJAX_FROM = "ajax.googleapis.com"
private const val AJAX_TO = "ajax.loli.net"
private const val IPIFY_FROM = "api.ipify.org"
private const val IPIFY_TO = "api64.ipify.org"

internal fun isBlockedHostPath(host: String, path: String): Boolean {
    val h = host.lowercase()
    val p = path.ifEmpty { "/" }
    return when {
        h == "firebase.googleapis.com" -> true
        h == "analytics.tiktok.com" -> true
        h == "connect.facebook.net" -> true
        h == "www.google.com" && (p == "/jsapi" || p.startsWith("/jsapi/")) -> true
        h == "accounts.google.com" && (p == "/gsi/client" || p.startsWith("/gsi/client/")) -> true
        else -> false
    }
}

internal fun isBlockedSurveyUrl(url: String): Boolean {
    val u = Uri.parse(url)
    val host = u.host ?: return false
    return isBlockedHostPath(host, u.path.orEmpty())
}

internal fun rewriteSurveyUrl(url: String): String {
    var out = url
    if (out.contains(RECAPTCHA_FROM)) out = out.replace(RECAPTCHA_FROM, RECAPTCHA_TO)
    if (out.contains(AJAX_FROM)) out = out.replace(AJAX_FROM, AJAX_TO)
    if (out.contains(IPIFY_FROM)) out = out.replace(IPIFY_FROM, IPIFY_TO)
    return out
}

enum class SurveyOutcome { SUCCESS, INELIGIBLE, OUT, NEUTRAL }

internal data class SurveyResult(
    val outcome: SurveyOutcome = SurveyOutcome.NEUTRAL,
    val gcText: String? = null,
    val checkHistory: Boolean = false,
    val messageId: String? = null
) {
    val ratingUrl: String?
        get() = messageId?.takeIf { it.startsWith("http://", true) || it.startsWith("https://", true) }
}

private const val RESULT_HOST = "moonbazaar.xyz"
private const val RESULT_PATH = "/home/surveys"

internal fun parseSurveyResult(host: String, path: String, query: Map<String, String>): SurveyResult? {
    if (!host.equals(RESULT_HOST, ignoreCase = true)) return null
    if (path.trimEnd('/') != RESULT_PATH) return null
    val status = query["status"]?.trim()
    val type = query["type"]?.trim()?.lowercase()
    val gcRaw = (query["gc"] ?: query["GC"])?.trim()
    val msgId = query["cpx_message_id"]?.trim()?.takeIf { it.isNotEmpty() }
    val recognized = status == "1" || status == "2" || type == "complete" || type == "out" || msgId != null
    if (!recognized) return null
    val outcome = when {
        type == "complete" -> SurveyOutcome.SUCCESS
        type == "out" -> SurveyOutcome.OUT
        status == "1" -> SurveyOutcome.SUCCESS
        status == "2" -> SurveyOutcome.INELIGIBLE
        else -> SurveyOutcome.NEUTRAL
    }
    val checkHistory = gcRaw?.equals("check_history", ignoreCase = true) == true
    val gcText = if (gcRaw.isNullOrEmpty() || checkHistory) null else gcRaw
    return SurveyResult(outcome, gcText, checkHistory, msgId)
}

internal fun parseSurveyResultUrl(url: String): SurveyResult? {
    val u = Uri.parse(url)
    val host = u.host ?: return null
    val path = u.path ?: return null
    val q = HashMap<String, String>()
    u.queryParameterNames?.forEach { name -> u.getQueryParameter(name)?.let { q[name] = it } }
    return parseSurveyResult(host, path, q)
}
