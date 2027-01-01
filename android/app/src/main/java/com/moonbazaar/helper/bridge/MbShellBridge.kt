package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.util.Base64
import android.util.Log
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import com.moonbazaar.helper.MainActivity
import org.json.JSONObject

/** 桌面 shell UI WebView 与原生标签管理器之间的桥。 */
class MbShellBridge(
    private val activity: MainActivity,
    private val uiWebView: WebView,
    private val tabContainer: FrameLayout,
    private val api: MbApiDispatcher,
    private val integrityAllowed: () -> Boolean
) {
    lateinit var tabs: MbTabManager

    /** JS 侧当前是否有全屏浮层（菜单 / 标签网格 / 二级页 / 失败页 / 弹窗），用于返回键拦截。 */
    @Volatile
    var overlayOpen: Boolean = false
        private set

    /** JS 侧当前是否显示首页（应用页，而非浏览器标签）。 */
    @Volatile
    var homeVisible: Boolean = true
        private set

    @JavascriptInterface
    fun call(id: String, method: String, argsJson: String) {
        val safeId = id.toLongOrNull() ?: 0L
        // 异步执行，避免 AI 请求等耗时通道阻塞 WebView JS 线程
        Thread({ postResolve(safeId, invokeSync(method, argsJson)) }, "mb-bridge-call").start()
    }

    /** 标签内注入脚本同步 IPC 入口 */
    fun invokeSync(method: String, argsJson: String): String = api.invoke(method, argsJson)

    private fun b64(text: String): String =
        Base64.encodeToString(text.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)

    fun postResolve(id: Long, resultJson: String) {
        val safe = b64(resultJson)
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "(function(){var h=window.__mbNativeHooks;if(h&&h.resolve){h.resolve($id,'$safe');return;}" +
                    "if(window.AndroidBridge&&window.AndroidBridge.resolve){window.AndroidBridge.resolve($id,'$safe');}})()", null)
        }
    }

    fun resolveEval(id: String, resultJson: String) {
        val safe = b64(resultJson)
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "window.__mbNativeHooks && window.__mbNativeHooks.resolveEval('$id','$safe')", null)
        }
    }

    fun emit(channel: String, dataJson: String) {
        val safe = b64(dataJson)
        val ch = channel.replace("'", "")
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "(function(){var h=window.__mbNativeHooks;if(h&&h.emit){h.emit('$ch','$safe');return;}" +
                    "if(window.AndroidBridge&&window.AndroidBridge.emit){window.AndroidBridge.emit('$ch','$safe');}})()", null)
        }
    }

    fun emitWebviewEvent(id: String, event: String, payloadJson: String) {
        if (id.isBlank()) return
        val safe = b64(payloadJson)
        val ev = event.replace("'", "")
        val safeId = id.replace("'", "")
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "(function(){var h=window.__mbNativeHooks;if(h&&h.dispatchWebviewEvent){h.dispatchWebviewEvent('$safeId','$ev','$safe');return;}" +
                    "if(window.AndroidBridge&&window.AndroidBridge.dispatchWebviewEvent){window.AndroidBridge.dispatchWebviewEvent('$safeId','$ev','$safe');}})()", null)
        }
    }

    @JavascriptInterface
    fun registerWebview(id: String, pane: String, userAgent: String) = tabs.register(id, pane, userAgent)

    @JavascriptInterface
    fun unregisterWebview(id: String) = tabs.unregister(id)

    @JavascriptInterface
    fun loadWebview(id: String, url: String) = tabs.load(id, url)

    @JavascriptInterface
    fun webviewAction(id: String, action: String, arg: String) = tabs.action(id, action, arg)

    @JavascriptInterface
    fun setActiveWebview(id: String) = tabs.setActive(id)

    @JavascriptInterface
    fun setSplitPair(mainId: String, splitId: String) = tabs.setSplitPair(mainId, splitId)

    /** 标签画面缩略图（data:image/png;base64,...），供标签网格预览。 */
    @JavascriptInterface
    fun snapshot(id: String): String = tabs.snapshot(id)

    /** 在标签 WebView 中执行脚本，结果经 resolveEval 异步回传。 */
    @JavascriptInterface
    fun evalWebview(id: String, code: String, evalId: String) {
        tabs.eval(id, code) { result -> resolveEval(evalId, result) }
    }

    @JavascriptInterface
    fun toast(msg: String) {
        val text = msg.trim().take(220)
        if (text.isEmpty()) return
        activity.runOnUiThread {
            runCatching { Toast.makeText(activity.applicationContext, text, Toast.LENGTH_SHORT).show() }
        }
    }

    /** 同步文件选择（base64 返回 {name,size,base64}），超时或取消返回空串。 */
    @JavascriptInterface
    fun pickFile(accept: String): String = activity.pickFileBlocking(accept)

    @JavascriptInterface
    fun setUiState(overlay: Int, home: Int) {
        overlayOpen = overlay == 1
        homeVisible = home == 1
    }

    @JavascriptInterface
    fun setViewport(leftPx: Int, topPx: Int, widthPx: Int, heightPx: Int, visible: Int) {
        activity.runOnUiThread {
            // JS 传入的是 CSS px（getBoundingClientRect），Android LayoutParams 用物理像素 → 乘 density。
            // v1.0.5 这里误除以 density，覆盖区被缩成约 1/3 大小。
            val density = activity.resources.displayMetrics.density.coerceAtLeast(0.1f)
            val l = MbWebProbe.cssToPx(leftPx, density).coerceAtLeast(0)
            val t = MbWebProbe.cssToPx(topPx, density).coerceAtLeast(0)
            val w = MbWebProbe.cssToPx(widthPx, density).coerceAtLeast(1)
            val h = MbWebProbe.cssToPx(heightPx, density).coerceAtLeast(1)
            val want = if (visible == 1) View.VISIBLE else View.GONE
            if (tabContainer.visibility != want) {
                Log.d(MbTabManager.TAG, "viewport visible=${visible == 1} rect=($l,$t,${w}x$h) density=$density")
            }
            tabContainer.visibility = want
            val lp = FrameLayout.LayoutParams(w, h).apply { leftMargin = l; topMargin = t }
            tabContainer.layoutParams = lp
            tabContainer.bringToFront()
        }
    }

    @JavascriptInterface
    fun openAiPanel() {
        activity.runOnUiThread { uiWebView.evaluateJavascript("window.MBOpenAi && window.MBOpenAi('ask')", null) }
    }

    /** 已验签并缓存的云端 UI/配置包；断网或校验失败时返回 {}，使用内置默认资源。 */
    @JavascriptInterface
    fun getHotUiBundle(): String = JSONObject(MbHotUpdate.bundle()).toString()

    @SuppressLint("SetJavaScriptEnabled")
    fun configureShellWebView() {
        uiWebView.settings.javaScriptEnabled = true
        uiWebView.settings.domStorageEnabled = true
        uiWebView.settings.allowFileAccess = true
        uiWebView.settings.allowContentAccess = true
        uiWebView.settings.useWideViewPort = false
        uiWebView.settings.loadWithOverviewMode = false
        uiWebView.isNestedScrollingEnabled = false
        uiWebView.overScrollMode = View.OVER_SCROLL_NEVER
        uiWebView.addJavascriptInterface(this, "AndroidBridge")
        uiWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val u = url ?: return false
                if (u.startsWith("http://", true) || u.startsWith("https://", true)) {
                    activity.openExternal(u)
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                Log.d(MbTabManager.TAG, "shell ui finished: $url")
                applyLayoutMode()
            }

            override fun onReceivedError(view: WebView?, request: android.webkit.WebResourceRequest?, error: android.webkit.WebResourceError?) {
                Log.w(MbTabManager.TAG, "shell ui load error: ${request?.url} ${error?.errorCode} ${error?.description}")
            }
        }
        // 注意：这里不调用 loadUrl —— 由 MainActivity 在 installShellChromeClient() 之后再调 loadShellUi()，
        // 保证「配置 WebSettings → 绑定 Client/ChromeClient → 最后 loadUrl」的顺序。
    }

    /** 外壳 UI 加载入口：仅在全部配置与 Client 绑定完成后调用一次。 */
    fun loadShellUi() {
        uiWebView.loadUrl("file:///android_asset/mbui/index.html")
    }

    fun applyLayoutMode() {
        val tablet = activity.resources.configuration.smallestScreenWidthDp >= 600 ||
            activity.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val cls = if (tablet) "mb-tablet" else "mb-phone"
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "document.documentElement.classList.add('mb-android','$cls');" +
                    "document.documentElement.classList.remove('${if (tablet) "mb-phone" else "mb-tablet"}');" +
                    "window.__mcBridge && window.__mcBridge.syncViewportNow && window.__mcBridge.syncViewportNow();", null)
        }
    }
}
