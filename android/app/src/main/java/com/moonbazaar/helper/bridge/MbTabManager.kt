package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebChromeClient
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.moonbazaar.helper.data.AiJsBridge
import com.moonbazaar.helper.data.AiRepository
import com.moonbazaar.helper.data.AppConfig
import com.moonbazaar.helper.data.KeyVault
import com.moonbazaar.helper.data.SiteCookie
import com.moonbazaar.helper.ui.isBlockedSurveyUrl
import com.moonbazaar.helper.ui.rewriteSurveyUrl
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.ConcurrentHashMap

/** 多标签原生 WebView 管理器：每个标签独立 WebView / Cookie / 历史，切回不丢页面。 */
class MbTabManager(
    private val context: Context,
    private val container: FrameLayout,
    private val aiRepo: AiRepository,
    private val integrityAllowed: () -> Boolean,
    private val shellBridge: MbShellBridge
) {
    private val tabs = ConcurrentHashMap<String, WebView>()
    private val panes = ConcurrentHashMap<String, String>()
    private var activeId: String? = null
    private val injectScript: String by lazy {
        runCatching {
            context.assets.open("mbui/preload-inject.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
    }

    fun register(id: String, pane: String, userAgent: String) {
        if (tabs.containsKey(id)) return
        panes[id] = pane
        val wv = createWebView(userAgent)
        tabs[id] = wv
        shellBridge.emit("tab-registered", JSONObject().put("id", id).put("pane", pane).toString())
    }

    fun unregister(id: String) {
        val wv = tabs.remove(id) ?: return
        panes.remove(id)
        if (activeId == id) {
            activeId = null
            container.removeAllViews()
        }
        runCatching {
            wv.stopLoading()
            wv.removeAllViews()
            wv.destroy()
        }
    }

    fun load(id: String, url: String) {
        val wv = tabs[id] ?: return
        val safe = url.trim().ifBlank { AppConfig.SITE_HOME_URL }
        if (!safe.startsWith("http://", true) && !safe.startsWith("https://", true)) return
        runCatching { wv.loadUrl(rewriteSurveyUrl(safe)) }
    }

    fun setActive(id: String?) {
        if (id == activeId) return
        activeId = id
        container.removeAllViews()
        if (id == null) return
        val wv = tabs[id] ?: return
        wv.isNestedScrollingEnabled = false
        wv.overScrollMode = View.OVER_SCROLL_ALWAYS
        container.addView(wv, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        wv.bringToFront()
    }

    fun action(id: String, action: String, arg: String = "") {
        val wv = tabs[id] ?: return
        when (action) {
            "back" -> if (wv.canGoBack()) wv.goBack()
            "forward" -> if (wv.canGoForward()) wv.goForward()
            "reload" -> wv.reload()
            "stop" -> wv.stopLoading()
            "zoom" -> runCatching { wv.settings.textZoom = arg.toIntOrNull()?.coerceIn(50, 200) ?: 100 }
            "ai-entry" -> wv.evaluateJavascript("window.MBOpenAi && window.MBOpenAi()", null)
        }
        emitState(id, wv)
    }

    fun eval(id: String, code: String, onResult: (String) -> Unit) {
        val wv = tabs[id] ?: return onResult("null")
        runCatching { wv.evaluateJavascript(code) { onResult(it) } }.onFailure { onResult("null") }
    }

    fun activeId(): String? = activeId

    fun goBackIfPossible(): Boolean {
        val wv = tabs[activeId] ?: return false
        if (!wv.canGoBack()) return false
        wv.goBack()
        return true
    }

    fun destroyAll() {
        tabs.values.forEach { wv -> runCatching { wv.stopLoading(); wv.destroy() } }
        tabs.clear()
        panes.clear()
        activeId = null
        container.removeAllViews()
    }

    private fun emitState(id: String, wv: WebView) {
        val state = JSONObject()
            .put("url", wv.url ?: "")
            .put("canBack", wv.canGoBack())
            .put("canForward", wv.canGoForward()).toString()
        shellBridge.emit("webview-state", JSONObject().put("id", id).put("state", state).toString())
    }

    private fun signal(id: String, event: String, payload: JSONObject = JSONObject()) {
        shellBridge.emitWebviewEvent(id, event, payload.toString())
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(userAgent: String): WebView = WebView(context).apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setBackgroundColor(android.graphics.Color.WHITE)
        // 关键：不参与 Compose/父级嵌套滚动，WebView 自己处理纵向触摸滚动
        isNestedScrollingEnabled = false
        overScrollMode = View.OVER_SCROLL_ALWAYS
        isHorizontalScrollBarEnabled = false
        isVerticalScrollBarEnabled = true
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.useWideViewPort = false
        settings.loadWithOverviewMode = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        CookieManager.getInstance().setAcceptCookie(true)
        val uaSuffix = " MoonBazaarHelper/Android android-v1.0.2"
        settings.userAgentString = (userAgent.ifBlank { settings.userAgentString }) + uaSuffix
        addJavascriptInterface(AiJsBridge(this, aiRepo, integrityAllowed), AiJsBridge.NAME)
        addJavascriptInterface(MbTabBridge(shellBridge), "MbNative")

        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                if (isBlockedSurveyUrl(u)) return true
                val rw = rewriteSurveyUrl(u)
                if (rw != u) { view?.loadUrl(rw); return true }
                signal(idFor(this@apply), "did-navigate", JSONObject().put("url", u))
                return false
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val u = url ?: return false
                if (isBlockedSurveyUrl(u)) return true
                val rw = rewriteSurveyUrl(u)
                if (rw != u) { view?.loadUrl(rw); return true }
                signal(idFor(this@apply), "did-navigate", JSONObject().put("url", u))
                return false
            }

            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val u = request?.url?.toString() ?: return null
                if (isBlockedSurveyUrl(u)) {
                    return WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(),
                        ByteArrayInputStream(ByteArray(0)))
                }
                val rw = rewriteSurveyUrl(u)
                if (rw != u) {
                    return runCatching {
                        val conn = java.net.URL(rw).openConnection() as java.net.HttpURLConnection
                        conn.connectTimeout = 15000
                        conn.readTimeout = 20000
                        val ct = conn.contentType ?: "text/plain"
                        WebResourceResponse(ct.substringBefore(';'), "utf-8", conn.responseCode,
                            conn.responseMessage ?: "OK", conn.headerFields.mapValues { it.value.firstOrNull() ?: "" },
                            conn.inputStream)
                    }.getOrNull()
                }
                return null
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                signal(idFor(this@apply), "did-start-loading")
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                SiteCookie.sync()
                val wid = idFor(this@apply)
                signal(wid, "did-stop-loading", JSONObject().put("url", url ?: ""))
                signal(wid, "did-navigate", JSONObject().put("url", url ?: ""))
                signal(wid, "page-title-updated", JSONObject().put("title", view?.title ?: url ?: ""))
                emitState(wid, view ?: return)
                if (injectScript.isNotBlank()) {
                    val b64 = Base64.encodeToString(injectScript.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                    view.evaluateJavascript("(function(){try{(0,eval)(atob('$b64'))}catch(e){console.error('[MB]',e)}})()", null)
                }
            }

        }
        webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView?, title: String?) {
                signal(idFor(this@apply), "page-title-updated", JSONObject().put("title", title ?: ""))
            }
        }
    }

    private fun idFor(wv: WebView): String = tabs.entries.firstOrNull { it.value === wv }?.key.orEmpty()
}

/** 供标签内注入脚本调用的同名原生桥，响应与 shell 一致的 IPC 通道。 */
class MbTabBridge(private val shell: MbShellBridge) {
    @JavascriptInterface
    fun invoke(channel: String, argsJson: String): String = shell.invokeSync(channel, argsJson)
}

/** 保留 KeyVault 引用，避免 R8 在桥接初始化时裁剪 Keystore 加密实现 */
internal val mbKeyVault = KeyVault
