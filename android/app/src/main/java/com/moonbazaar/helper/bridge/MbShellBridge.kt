package com.moonbazaar.helper.bridge

import android.annotation.SuppressLint
import android.util.Base64
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.moonbazaar.helper.MainActivity
import org.json.JSONObject
import kotlin.math.roundToInt

/** 桌面 shell UI WebView 与原生标签管理器之间的桥。 */
class MbShellBridge(
    private val activity: MainActivity,
    private val uiWebView: WebView,
    private val tabContainer: FrameLayout,
    private val api: MbApiDispatcher,
    private val integrityAllowed: () -> Boolean
) {
    lateinit var tabs: MbTabManager

    @JavascriptInterface
    fun call(id: String, method: String, argsJson: String) {
        postResolve(id, invokeSync(method, argsJson))
    }

    /** 标签内注入脚本同步 IPC 入口 */
    fun invokeSync(method: String, argsJson: String): String = api.invoke(method, argsJson)

    fun postResolve(id: String, resultJson: String) {
        uiWebView.post {
            val safe = Base64.encodeToString(resultJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
            uiWebView.evaluateJavascript(
                "window.AndroidBridge && window.AndroidBridge.resolve($id, atob('$safe'))", null)
        }
    }

    fun emit(channel: String, dataJson: String) {
        val safe = Base64.encodeToString(dataJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "window.AndroidBridge && window.AndroidBridge.emit('$channel', atob('$safe'))", null)
        }
    }

    fun emitWebviewEvent(id: String, event: String, payloadJson: String) {
        val safe = Base64.encodeToString(payloadJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "window.AndroidBridge && window.AndroidBridge.dispatchWebviewEvent('$id','$event',atob('$safe'))", null)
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
    fun setViewport(leftPx: Int, topPx: Int, widthPx: Int, heightPx: Int, visible: Int) {
        activity.runOnUiThread {
            val density = activity.resources.displayMetrics.density.coerceAtLeast(0.75f)
            val l = (leftPx / density).roundToInt()
            val t = (topPx / density).roundToInt()
            val w = (widthPx / density).roundToInt().coerceAtLeast(1)
            val h = (heightPx / density).roundToInt().coerceAtLeast(1)
            tabContainer.visibility = if (visible == 1) View.VISIBLE else View.GONE
            val lp = FrameLayout.LayoutParams(w, h).apply { leftMargin = l; topMargin = t }
            tabContainer.layoutParams = lp
            tabContainer.bringToFront()
        }
    }

    @JavascriptInterface
    fun openAiPanel() {
        activity.runOnUiThread { uiWebView.evaluateJavascript("window.MBOpenAi && window.MBOpenAi()", null) }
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
        }
        uiWebView.loadUrl("file:///android_asset/mbui/index.html")
    }

    fun applyLayoutMode() {
        val tablet = activity.resources.configuration.smallestScreenWidthDp >= 600 ||
            activity.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val cls = if (tablet) "mb-tablet" else "mb-phone"
        uiWebView.post {
            uiWebView.evaluateJavascript(
                "document.documentElement.classList.add('mb-android','$cls');" +
                    "document.documentElement.classList.remove('${if (tablet) "mb-phone" else "mb-tablet"}');", null)
        }
    }
}
