package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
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
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 多标签原生 WebView 管理器：每个标签独立 WebView / Cookie / 历史，切回不丢页面；支持平板分屏与下载/扩展注入。 */
class MbTabManager(
    private val context: Context,
    private val container: FrameLayout,
    private val aiRepo: AiRepository,
    private val integrityAllowed: () -> Boolean,
    private val shellBridge: MbShellBridge,
    private val downloads: MbDownloads,
    private val extensions: MbExtensions
) {
    private val tabs = ConcurrentHashMap<String, WebView>()
    private val panes = ConcurrentHashMap<String, String>()
    private val pendingLoads = ConcurrentHashMap<String, String>()
    private val snapCache = ConcurrentHashMap<String, Pair<Long, String>>()
    private var activeId: String? = null
    private var splitId: String? = null
    private val injectScript: String by lazy {
        runCatching {
            context.assets.open("mbui/preload-inject.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
    }

    fun register(id: String, pane: String, userAgent: String) {
        if (tabs.containsKey(id) || panes.containsKey(id)) return
        panes[id] = pane
        container.post {
            if (tabs.containsKey(id)) return@post
            val wv = createWebView(id, userAgent)
            tabs[id] = wv
            shellBridge.emit("tab-registered", JSONObject().put("id", id).put("pane", pane).toString())
            val pending = pendingLoads.remove(id)
            if (!pending.isNullOrBlank()) loadInternal(wv, pending)
            if (activeId == id || splitId == id) renderContainer()
        }
    }

    fun unregister(id: String) {
        pendingLoads.remove(id)
        snapCache.remove(id)
        val wv = tabs.remove(id)
        panes.remove(id)
        if (activeId == id) activeId = null
        if (splitId == id) splitId = null
        container.post {
            if (wv != null) {
                runCatching {
                    (wv.parent as? ViewGroup)?.removeView(wv)
                    wv.stopLoading()
                    wv.removeAllViews()
                    wv.destroy()
                }
            }
            renderContainer()
        }
    }

    fun load(id: String, url: String) {
        val safe = url.trim().ifBlank { AppConfig.SITE_HOME_URL }
        if (!safe.startsWith("http://", true) && !safe.startsWith("https://", true)) return
        val wv = tabs[id]
        if (wv == null) {
            pendingLoads[id] = safe
            return
        }
        container.post { loadInternal(wv, safe) }
    }

    private fun loadInternal(wv: WebView, url: String) {
        runCatching { wv.loadUrl(rewriteSurveyUrl(url)) }
    }

    fun setActive(id: String?) {
        if (id == activeId) return
        activeId = id
        container.post { renderContainer() }
    }

    /** 分屏对：mainId 全屏主窗格，splitId 为同标签副窗格（空串表示退出分屏）。 */
    fun setSplitPair(mainId: String?, split: String?) {
        val m = mainId?.takeIf { it.isNotBlank() }
        val s = split?.takeIf { it.isNotBlank() && it != m }
        if (m != null && m != activeId) activeId = m
        if (splitId == s) return
        splitId = s
        container.post { renderContainer() }
    }

    private fun renderContainer() {
        container.removeAllViews()
        val main = activeId?.let { tabs[it] } ?: return
        val splitWv = splitId?.takeIf { it != activeId }?.let { tabs[it] }
        try {
            if (splitWv != null) {
                // 平板分屏：左右各 50%
                val total = (container.width.takeIf { it > 0 }
                    ?: container.layoutParams?.width?.takeIf { it > 0 }
                    ?: context.resources.displayMetrics.widthPixels).coerceAtLeast(2)
                val half = total / 2
                val lpMain = FrameLayout.LayoutParams(half, ViewGroup.LayoutParams.MATCH_PARENT)
                val lpSplit = FrameLayout.LayoutParams(half, ViewGroup.LayoutParams.MATCH_PARENT).apply { leftMargin = half }
                prepare(main)
                prepare(splitWv)
                container.addView(main, lpMain)
                container.addView(splitWv, lpSplit)
                splitWv.bringToFront()
            } else {
                prepare(main)
                container.addView(main, FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                main.bringToFront()
            }
        } catch (_: Throwable) {
            // 容器重排异常不影响 WebView 自身生命周期
        }
    }

    private fun prepare(wv: WebView) {
        runCatching { (wv.parent as? ViewGroup)?.removeView(wv) }
        wv.isNestedScrollingEnabled = false
        wv.overScrollMode = View.OVER_SCROLL_ALWAYS
        wv.visibility = View.VISIBLE
    }

    fun action(id: String, action: String, arg: String = "") {
        val wv = tabs[id] ?: return
        container.post {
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
    }

    fun eval(id: String, code: String, onResult: (String) -> Unit) {
        val wv = tabs[id] ?: return onResult("null")
        container.post {
            runCatching { wv.evaluateJavascript(code) { r -> onResult(r ?: "null") } }
                .onFailure { onResult("null") }
        }
    }

    /** 捕获当前标签画面缩略图（data:image/png;base64,...），短时缓存，供标签网格使用。 */
    fun snapshot(id: String): String {
        val wv = tabs[id] ?: return ""
        val now = System.currentTimeMillis()
        snapCache[id]?.let { (ts, data) -> if (now - ts < 1200) return data }
        var out = ""
        val latch = CountDownLatch(1)
        container.post {
            try {
                val cw = wv.width
                val ch = wv.height
                if (cw > 0 && ch > 0) {
                    val w = 200
                    val h = (ch.toFloat() * w / cw).toInt().coerceIn(1, 420)
                    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val canvas = Canvas(bmp)
                    canvas.drawColor(android.graphics.Color.WHITE)
                    wv.draw(canvas)
                    val bos = ByteArrayOutputStream()
                    bmp.compress(Bitmap.CompressFormat.PNG, 65, bos)
                    bmp.recycle()
                    out = "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP)
                }
            } catch (_: Throwable) {
            } finally {
                latch.countDown()
            }
        }
        latch.await(800, TimeUnit.MILLISECONDS)
        snapCache[id] = now to out
        if (snapCache.size > 16) snapCache.keys.firstOrNull()?.let { snapCache.remove(it) }
        return out
    }

    fun activeId(): String? = activeId

    fun goBackIfPossible(): Boolean {
        val wv = tabs[activeId] ?: return false
        return runCatching {
            if (wv.canGoBack()) {
                wv.goBack()
                true
            } else false
        }.getOrDefault(false)
    }

    fun destroyAll() {
        container.post {
            tabs.values.forEach { wv ->
                runCatching {
                    (wv.parent as? ViewGroup)?.removeView(wv)
                    wv.stopLoading()
                    wv.destroy()
                }
            }
            tabs.clear()
            panes.clear()
            pendingLoads.clear()
            snapCache.clear()
            activeId = null
            splitId = null
            container.removeAllViews()
        }
    }

    private fun emitState(id: String, wv: WebView) {
        val state = JSONObject()
            .put("url", wv.url ?: "")
            .put("canBack", wv.canGoBack())
            .put("canForward", wv.canGoForward()).toString()
        shellBridge.emit("webview-state", JSONObject().put("id", id).put("state", state).toString())
    }

    private fun signal(id: String, event: String, payload: JSONObject = JSONObject()) {
        if (id.isBlank()) return
        shellBridge.emitWebviewEvent(id, event, payload.toString())
    }

    private fun injectScriptWhenReady(wv: WebView, script: String) {
        if (script.isBlank()) return
        val b64 = Base64.encodeToString(script.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        wv.evaluateJavascript(
            "(function(){try{var s=new TextDecoder().decode(Uint8Array.from(atob('$b64'),function(c){return c.charCodeAt(0)}));(0,eval)(s)}catch(e){console.error('[MB]',e)}})()",
            null
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(id: String, userAgent: String): WebView = WebView(context).apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setBackgroundColor(android.graphics.Color.WHITE)
        // 关键：不参与父级嵌套滚动，WebView 自己处理纵向触摸滚动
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
        settings.setSupportZoom(true)
        settings.builtInZoomControls = false
        CookieManager.getInstance().setAcceptCookie(true)
        val uaSuffix = " MoonBazaarHelper/Android android-v1.0.4"
        settings.userAgentString = (userAgent.ifBlank { settings.userAgentString }) + uaSuffix
        addJavascriptInterface(AiJsBridge(this, aiRepo, integrityAllowed), AiJsBridge.NAME)
        addJavascriptInterface(MbTabBridge(shellBridge), "MbNative")

        setDownloadListener(object : android.webkit.DownloadListener {
            override fun onDownloadStart(
                url: String?, userAgent: String?, contentDisposition: String?,
                mimetype: String?, contentLength: Long
            ) {
                if (url.isNullOrBlank()) return
                downloads.enqueue(url, userAgent, contentDisposition, mimetype, contentLength) {
                    shellBridge.emit("downloads-changed", "{}")
                }
            }
        })

        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                return handleUrl(view, id, u)
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val u = url ?: return false
                return handleUrl(view, id, u)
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
                snapCache.remove(id)
                signal(id, "did-start-loading")
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                SiteCookie.sync()
                val w = view ?: return
                val safeUrl = url ?: ""
                signal(id, "did-stop-loading", JSONObject().put("url", safeUrl))
                signal(id, "did-navigate", JSONObject().put("url", safeUrl))
                signal(id, "page-title-updated", JSONObject().put("title", w.title ?: safeUrl))
                emitState(id, w)
                injectScriptWhenReady(w, injectScript)
                // 扩展内容脚本：仅注入已启用、匹配当前 URL 且通过 MV3 子集策略校验的扩展
                runCatching { extensions.scriptsForUrl(safeUrl) }.getOrDefault(emptyList<String>()).forEach { code ->
                    injectScriptWhenReady(w, code)
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == false) return
                val payload = JSONObject()
                    .put("id", id)
                    .put("url", request?.url?.toString() ?: view?.url ?: "")
                    .put("isMainFrame", true)
                    .put("errorCode", error?.errorCode ?: 0)
                    .put("errorDescription", error?.description?.toString() ?: "页面加载失败")
                shellBridge.emit("webview-load-failed", payload.toString())
                signal(id, "did-fail-load", payload)
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView?, title: String?) {
                signal(idFor(view) ?: id, "page-title-updated", JSONObject().put("title", title ?: ""))
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                val progress = newProgress.coerceIn(0, 100)
                shellBridge.emit("chrome:progress", JSONObject()
                    .put("id", idFor(view) ?: id)
                    .put("progress", progress)
                    .put("loading", progress < 100).toString())
            }
        }
    }

    /** 处理标签内导航：拦截外部协议与问卷跳转，其余交给 WebView。 */
    private fun handleUrl(view: WebView?, id: String, u: String): Boolean {
        val lower = u.lowercase()
        if (lower.startsWith("mailto:") || lower.startsWith("tel:") || lower.startsWith("sms:")) {
            runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            return true
        }
        if (!lower.startsWith("http://") && !lower.startsWith("https://") &&
            !lower.startsWith("about:") && !lower.startsWith("blob:") && !lower.startsWith("data:")) {
            return true
        }
        if (isBlockedSurveyUrl(u)) return true
        val rw = rewriteSurveyUrl(u)
        if (rw != u) {
            view?.loadUrl(rw)
            return true
        }
        signal(id, "did-navigate", JSONObject().put("url", u))
        return false
    }

    private fun idFor(wv: WebView?): String? {
        if (wv == null) return null
        return tabs.entries.firstOrNull { it.value === wv }?.key
    }
}

/** 供标签内注入脚本调用的同名原生桥，响应与 shell 一致的 IPC 通道。 */
class MbTabBridge(private val shell: MbShellBridge) {
    @JavascriptInterface
    fun invoke(channel: String, argsJson: String): String = shell.invokeSync(channel, argsJson)
}

/** 保留 KeyVault 引用，避免 R8 在桥接初始化时裁剪 Keystore 加密实现 */
internal val mbKeyVault = KeyVault
