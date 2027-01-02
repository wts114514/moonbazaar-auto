package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.moonbazaar.helper.MainActivity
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
import java.util.concurrent.atomic.AtomicLong

/**
 * 多标签原生 WebView 管理器：每个标签独立 WebView / Cookie / 历史，切回不丢页面；支持平板分屏与下载/扩展注入。
 *
 * v1.0.6（真机白屏修复）：
 *  - 原生标签 WebView 从未被创建：android-bridge.js 的 customElements.define('webview') 因标签名不含连字符抛
 *    SyntaxError，中断脚本导致 __mcBridge 与视口同步从未初始化。页面侧已改为合法的 mb-webview；
 *    此处配合补齐加载诊断：每个阶段写 Log（TAG=MbWeb），便于 logcat 定位 URL / HTTP / SSL / JS 错误 / DOM 长度；
 *  - 严格顺序：createWebView 内「WebSettings（JS/DOM/database/mixed content/cache/UA）→ Client/ChromeClient/
 *    DownloadListener/JS 接口 → 最后 loadUrl」，内部 loadInternal 是唯一发起加载入口；
 *  - 失败兜底：onReceivedError（主框架失败页、子资源仅记录）、onReceivedHttpError、onReceivedSslError、
 *    onPageFinished 后 DOM 空白探测（两次延时复检仍空白判失败）、30 秒加载超时，统一上报 webview-load-failed；
 *  - 主框架任意失败只上报一次，避免重复弹失败页 / 失败页被覆盖。
 */
class MbTabManager(
    private val host: MainActivity,
    private val container: FrameLayout,
    private val aiRepo: AiRepository,
    private val integrityAllowed: () -> Boolean,
    private val shellBridge: MbShellBridge,
    private val downloads: MbDownloads,
    private val extensions: MbExtensions
) {
    private val context: Context get() = host.applicationContext
    private val tabs = ConcurrentHashMap<String, WebView>()
    private val panes = ConcurrentHashMap<String, String>()
    private val pendingLoads = ConcurrentHashMap<String, String>()
    private val snapCache = ConcurrentHashMap<String, Pair<Long, String>>()
    private val loadingIds = ConcurrentHashMap.newKeySet<String>()
    private val timeoutRuns = ConcurrentHashMap<String, Runnable>()
    /** 当前一次加载已上报过失败（每个标签只在一次加载里上报一次，重试/新加载时清除）。 */
    private val failedIds = ConcurrentHashMap.newKeySet<String>()
    private val blankRuns = ConcurrentHashMap<String, Runnable>()
    private val probeTokens = ConcurrentHashMap<String, Long>()
    private val probeSeq = AtomicLong(0)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeId: String? = null
    private var splitId: String? = null
    private val injectScript: String by lazy {
        runCatching {
            context.assets.open("mbui/preload-inject.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
    }

    companion object {
        const val TAG = "MbWeb"
        private const val LOAD_TIMEOUT_MS = 30_000L
        private const val BLANK_PROBE_DELAY_MS = 1_600L
        private const val MAX_BLANK_PROBES = 2
        private const val UA_SUFFIX = " MoonBazaarHelper/Android android-v1.0.11"
        private const val PROBE_JS =
            "(function(){try{var b=document.body;var t=(b&&b.innerText)?String(b.innerText).replace(/\\s+/g,''):'';" +
                "return {href:String(location.href||''),title:String(document.title||''),ready:String(document.readyState||'')," +
                "textLen:t.length,bodyHtmlLen:b?b.innerHTML.length:0," +
                "docHtmlLen:document.documentElement?document.documentElement.outerHTML.length:0," +
                "images:document.images?document.images.length:0,scripts:document.scripts?document.scripts.length:0};" +
                "}catch(e){return {error:String(e&&e.message||e)};}})()"
    }

    fun register(id: String, pane: String, userAgent: String) {
        if (tabs.containsKey(id) || panes.containsKey(id)) return
        panes[id] = pane
        container.post {
            if (tabs.containsKey(id)) return@post
            // 顺序：createWebView 内部完成「配置 WebSettings → 绑定 Client / ChromeClient / Listener / JS 接口」
            val wv = createWebView(id, userAgent)
            tabs[id] = wv
            shellBridge.emit("tab-registered", JSONObject().put("id", id).put("pane", pane).toString())
            val pending = pendingLoads.remove(id)
            if (!pending.isNullOrBlank()) loadInternal(id, wv, pending)
            if (activeId == id || splitId == id) renderContainer()
        }
    }

    fun unregister(id: String) {
        pendingLoads.remove(id)
        snapCache.remove(id)
        clearLoadTimeout(id)
        cancelBlankProbe(id)
        failedIds.remove(id)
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
        container.post { if (tabs[id] === wv) loadInternal(id, wv, safe) }
    }

    /** 仅在 WebSettings 与全部 Client/Listener/JS 接口绑定完成后调用：任何 loadUrl 都必须走这里。 */
    private fun loadInternal(id: String, wv: WebView, url: String) {
        val target = rewriteSurveyUrl(url.trim().ifBlank { AppConfig.SITE_HOME_URL })
        failedIds.remove(id)
        cancelBlankProbe(id)
        armLoadTimeout(id, wv)
        Log.d(TAG, "[$id] loadUrl -> $target")
        runCatching { wv.loadUrl(target) }
            .onFailure { emitLoadFailed(id, target, -1, "无法发起加载：${it.message ?: "未知异常"}") }
    }

    fun setActive(id: String?) {
        if (id == activeId) return
        activeId = id
        container.post { renderContainer() }
    }

    /** 分屏仅在平板横屏生效（与外壳平板布局条件一致）；手机竖屏永远单标签占满 MATCH_PARENT。 */
    private fun splitAllowed(): Boolean {
        val c = host.resources.configuration
        return c.smallestScreenWidthDp >= 600 &&
            c.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
    }

    /** 分屏对：mainId 全屏主窗格，splitId 为同标签副窗格（空串表示退出分屏）。 */
    fun setSplitPair(mainId: String?, split: String?) {
        val m = mainId?.takeIf { it.isNotBlank() }
        val raw = split?.takeIf { it.isNotBlank() && it != m }
        // v1.0.7：忽略非平板横屏 / 未知 WebView 的分屏请求，避免手机页面被切成左右 50/50
        val s = if (raw != null && splitAllowed() && (tabs.containsKey(raw) || panes.containsKey(raw))) raw else null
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
                "reload" -> {
                    failedIds.remove(id)
                    cancelBlankProbe(id)
                    Log.d(TAG, "[$id] reload ${wv.url ?: ""}")
                    wv.reload()
                    armLoadTimeout(id, wv)
                }
                "stop" -> {
                    wv.stopLoading()
                    clearLoadTimeout(id)
                    cancelBlankProbe(id)
                    emitProgress(id, 100, false)
                }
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
        timeoutRuns.values.forEach { runCatching { mainHandler.removeCallbacks(it) } }
        timeoutRuns.clear()
        blankRuns.values.forEach { runCatching { mainHandler.removeCallbacks(it) } }
        blankRuns.clear()
        probeTokens.clear()
        loadingIds.clear()
        failedIds.clear()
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

    private fun emitProgress(id: String, progress: Int, loading: Boolean) {
        shellBridge.emit("chrome:progress", JSONObject()
            .put("id", id).put("progress", progress.coerceIn(0, 100)).put("loading", loading).toString())
    }

    private fun emitLoadFailed(id: String, url: String, errorCode: Int, description: String) {
        if (!failedIds.add(id)) return
        clearLoadTimeout(id)
        cancelBlankProbe(id)
        Log.w(TAG, "[$id] LOAD_FAILED code=$errorCode desc=$description url=$url")
        val payload = JSONObject()
            .put("id", id)
            .put("url", url)
            .put("isMainFrame", true)
            .put("errorCode", errorCode)
            .put("errorDescription", description)
        shellBridge.emit("webview-load-failed", payload.toString())
        emitProgress(id, 100, false)
        signal(id, "did-fail-load", payload)
    }

    /** 主框架加载超时兜底：30 秒未完成即上报失败，页面显示失败页（重试 / 系统浏览器），不再无限转圈。 */
    private fun armLoadTimeout(id: String, wv: WebView) {
        clearLoadTimeout(id)
        loadingIds.add(id)
        val run = Runnable {
            if (!loadingIds.remove(id)) return@Runnable
            timeoutRuns.remove(id)
            Log.w(TAG, "[$id] load timeout after ${LOAD_TIMEOUT_MS}ms url=${wv.url ?: ""}")
            runCatching { wv.stopLoading() }
            emitLoadFailed(id, wv.url ?: "", -8, "加载超时（30 秒），请检查网络后重试")
        }
        timeoutRuns[id] = run
        mainHandler.postDelayed(run, LOAD_TIMEOUT_MS)
    }

    private fun clearLoadTimeout(id: String) {
        loadingIds.remove(id)
        timeoutRuns.remove(id)?.let { runCatching { mainHandler.removeCallbacks(it) } }
    }

    private fun cancelBlankProbe(id: String) {
        probeTokens.remove(id)
        blankRuns.remove(id)?.let { runCatching { mainHandler.removeCallbacks(it) } }
    }

    /**
     * onPageFinished 后探测 DOM：记录 DOM 长度便于 logcat 定位；正文为空且 HTML 极短时延时复检，
     * 两次复检仍空白则上报失败页（覆盖「无 onReceivedError 但页面纯白」的场景）。
     */
    private fun probeDom(id: String, wv: WebView, url: String, attempt: Int) {
        val token = probeSeq.incrementAndGet()
        probeTokens[id] = token
        runCatching {
            wv.evaluateJavascript(PROBE_JS) { raw ->
                if (probeTokens[id] != token) return@evaluateJavascript
                val info = runCatching { JSONObject(raw ?: "{}") }.getOrNull() ?: JSONObject()
                val textLen = info.optInt("textLen", 0)
                val bodyHtmlLen = info.optInt("bodyHtmlLen", 0)
                val docHtmlLen = info.optInt("docHtmlLen", 0)
                Log.d(TAG, "[$id] DOM probe#$attempt href=${info.optString("href", url)} " +
                    "title=${info.optString("title", "")} ready=${info.optString("ready", "")} " +
                    "textLen=$textLen bodyHtmlLen=$bodyHtmlLen docHtmlLen=$docHtmlLen " +
                    "images=${info.optInt("images", 0)} scripts=${info.optInt("scripts", 0)} " +
                    "err=${info.optString("error", "")}")
                if (failedIds.contains(id)) return@evaluateJavascript
                if (!MbWebProbe.isBlank(textLen, bodyHtmlLen, docHtmlLen)) return@evaluateJavascript
                if (attempt < MAX_BLANK_PROBES) {
                    val run = Runnable {
                        if (probeTokens[id] != token) return@Runnable
                        val current = wv.url ?: ""
                        // 已重定向/跳转到新页面时放弃本次空白判定
                        if (current.isNotBlank() && url.isNotBlank() && current != url) return@Runnable
                        probeDom(id, wv, url, attempt + 1)
                    }
                    blankRuns[id] = run
                    mainHandler.postDelayed(run, BLANK_PROBE_DELAY_MS)
                } else {
                    emitLoadFailed(id, url.ifBlank { wv.url ?: "" }, -2, "页面内容为空（空白页：可能被网络或脚本拦截）")
                }
            }
        }.onFailure { Log.w(TAG, "[$id] DOM probe failed: ${it.message}") }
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
        // 不参与父级嵌套滚动，WebView 自己处理纵向触摸滚动
        isNestedScrollingEnabled = false
        overScrollMode = View.OVER_SCROLL_ALWAYS
        isHorizontalScrollBarEnabled = false
        isVerticalScrollBarEnabled = true

        // ---------- 第一步：配置 WebSettings（JS / DOM storage / database / mixed content / viewport / cache / UA） ----------
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.loadsImagesAutomatically = true
        // 响应式视口：遵循页面 <meta name="viewport">（width=device-width, initial-scale=1），不强制放大/缩小
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.textZoom = 100
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        // 兼容模式会拦截 https 页面里的 http 脚本 / XHR / iframe，站点资源混合时表现为一直加载
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.setSupportZoom(true)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        CookieManager.getInstance().setAcceptCookie(true)
        // v1.0.7：默认使用系统 Android 移动 UA；renderer 传入的桌面 UA 仅在用户开启「桌面版网站」时使用
        val desktopMode = context.getSharedPreferences("mb_config", Context.MODE_PRIVATE)
            .getString("desktopUA", "false") == "true"
        val mobileUa = runCatching { WebSettings.getDefaultUserAgent(context) }.getOrNull().orEmpty()
        settings.userAgentString = MbWebProbe.userAgent(mobileUa, userAgent, desktopMode, UA_SUFFIX)
        addJavascriptInterface(AiJsBridge(this, aiRepo, integrityAllowed), AiJsBridge.NAME)
        addJavascriptInterface(MbTabBridge(shellBridge), "MbNative")
        Log.d(TAG, "[$id] WebSettings ready: js=${settings.javaScriptEnabled} dom=${settings.domStorageEnabled} " +
            "db=${settings.databaseEnabled} mixed=ALWAYS_ALLOW wideViewPort=${settings.useWideViewPort} " +
            "overview=${settings.loadWithOverviewMode} textZoom=${settings.textZoom} desktopUA=$desktopMode " +
            "ua=${settings.userAgentString}")

        // ---------- 第二步：绑定 WebViewClient / WebChromeClient / DownloadListener（全部绑定完成前不触发 loadUrl） ----------
        setDownloadListener(object : DownloadListener {
            override fun onDownloadStart(
                url: String?, ua: String?, contentDisposition: String?,
                mimetype: String?, contentLength: Long
            ) {
                if (url.isNullOrBlank()) return
                downloads.enqueue(url, ua, contentDisposition, mimetype, contentLength) {
                    shellBridge.emit("downloads-changed", "{}")
                }
            }
        })

        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                Log.d(TAG, "[$id] shouldOverrideUrlLoading $u")
                return handleUrl(view, id, u)
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val u = url ?: return false
                Log.d(TAG, "[$id] shouldOverrideUrlLoading(legacy) $u")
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
                    }.onFailure { Log.w(TAG, "[$id] rewrite request failed $rw: ${it.message}") }.getOrNull()
                }
                return null
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                snapCache.remove(id)
                failedIds.remove(id)
                cancelBlankProbe(id)
                Log.d(TAG, "[$id] onPageStarted $url")
                if (view != null) armLoadTimeout(id, view)
                signal(id, "did-start-loading")
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                val w = view ?: return
                val safeUrl = url ?: w.url ?: ""
                clearLoadTimeout(id)
                Log.d(TAG, "[$id] onPageFinished url=$safeUrl title=${w.title ?: ""}")
                SiteCookie.sync()
                emitProgress(id, 100, false)
                signal(id, "did-stop-loading", JSONObject().put("url", safeUrl))
                signal(id, "did-navigate", JSONObject().put("url", safeUrl))
                signal(id, "page-title-updated", JSONObject().put("title", w.title?.takeIf { it.isNotBlank() } ?: safeUrl))
                emitState(id, w)
                // 探测 DOM 长度并做空白页兜底（失败时 emitLoadFailed 上报 webview-load-failed）
                probeDom(id, w, safeUrl, 0)
                injectScriptWhenReady(w, injectScript)
                // 扩展内容脚本：仅注入已启用、匹配当前 URL 且通过 MV3 子集策略校验的扩展
                runCatching { extensions.scriptsForUrl(safeUrl) }.getOrDefault(emptyList<String>()).forEach { code ->
                    injectScriptWhenReady(w, code)
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                val isMain = request?.isForMainFrame ?: true
                val u = request?.url?.toString() ?: view?.url ?: ""
                val code = error?.errorCode ?: 0
                val desc = error?.description?.toString() ?: ""
                Log.w(TAG, "[$id] onReceivedError main=$isMain code=$code desc=$desc url=$u")
                // 子资源失败仅记录日志，不打断主页面；主框架失败显示失败页
                if (!isMain) return
                emitLoadFailed(id, u, code, desc.ifBlank { "页面加载失败" })
            }

            override fun onReceivedHttpError(
                view: WebView?, request: WebResourceRequest?, errorResponse: WebResourceResponse?
            ) {
                val isMain = request?.isForMainFrame ?: true
                val status = errorResponse?.statusCode ?: 0
                val u = request?.url?.toString() ?: view?.url ?: ""
                Log.w(TAG, "[$id] onReceivedHttpError main=$isMain status=$status url=$u")
                if (!isMain) return
                if (status < 400) return
                emitLoadFailed(id, u, -status, "服务器返回 HTTP $status")
            }

            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: SslError?) {
                // 证书异常不静默放行，结束加载并提示，由用户决定重试或改用系统浏览器
                Log.w(TAG, "[$id] onReceivedSslError primary=${error?.primaryError} url=${error?.url ?: view?.url ?: ""}")
                runCatching { handler?.cancel() }
                emitLoadFailed(
                    id,
                    error?.url ?: view?.url ?: "",
                    -11,
                    "HTTPS 证书校验失败，已阻止加载"
                )
            }
        }

        webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                val cm = consoleMessage ?: return false
                val level = cm.messageLevel()
                val msg = "[$id] console[${level}] ${cm.message()} (${cm.sourceId()}:${cm.lineNumber()})"
                if (level == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, msg) else Log.d(TAG, msg)
                return false
            }

            override fun onReceivedTitle(view: WebView?, title: String?) {
                Log.d(TAG, "[$id] onReceivedTitle ${title ?: ""}")
                signal(idFor(view) ?: id, "page-title-updated", JSONObject().put("title", title ?: ""))
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                val progress = newProgress.coerceIn(0, 100)
                val tabId = idFor(view) ?: id
                emitProgress(tabId, progress, progress < 100)
                // 进度到 100 即补发 did-stop-loading，避免个别页面 onPageFinished 未回调时标签一直显示“加载中”
                if (progress >= 100) {
                    signal(tabId, "did-stop-loading", JSONObject().put("url", view?.url ?: ""))
                }
            }

            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                if (result == null) return false
                host.showJsAlert(message ?: "", result)
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                if (result == null) return false
                host.showJsConfirm(message ?: "", result)
                return true
            }

            override fun onJsPrompt(
                view: WebView?, url: String?, message: String?, defaultValue: String?, result: JsPromptResult?
            ): Boolean {
                if (result == null) return false
                host.showJsPrompt(message ?: "", defaultValue ?: "", result)
                return true
            }

            override fun onShowFileChooser(
                webView: WebView?, filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: WebChromeClient.FileChooserParams?
            ): Boolean = host.handleFileChooser(filePathCallback, fileChooserParams)
        }

        // 第三步（loadUrl）由 register / load → loadInternal 在全部配置完成后触发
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
