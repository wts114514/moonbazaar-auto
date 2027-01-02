package com.moonbazaar.helper

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.browser.customtabs.CustomTabsIntent
import com.moonbazaar.helper.bridge.MbApiDispatcher
import com.moonbazaar.helper.bridge.MbDownloads
import com.moonbazaar.helper.bridge.MbExtensions
import com.moonbazaar.helper.bridge.MbHotUpdate
import com.moonbazaar.helper.bridge.MbIntegrityState
import com.moonbazaar.helper.bridge.MbShellBridge
import com.moonbazaar.helper.bridge.MbTabManager
import com.moonbazaar.helper.data.AiRepository
import com.moonbazaar.helper.data.AndroidHeartbeat
import com.moonbazaar.helper.data.ApkIntegrity
import com.moonbazaar.helper.data.Session
import com.moonbazaar.helper.data.SiteCookie
import com.moonbazaar.helper.data.SiteRefresh
import com.moonbazaar.helper.data.isTrustedCallbackUri
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * MoonBazaar Helper Android 主入口（android-v1.0.11）。
 *
 * 手机与平板共用同一套桌面同源 UI（assets/mbui）与功能代码，Android 端额外叠加手机版 Chrome 风格外壳
 * （mchrome.js / mchrome.css）与原生态多标签 WebView 容器。
 */
class MainActivity : ComponentActivity() {

    private lateinit var uiWebView: WebView
    private lateinit var tabContainer: FrameLayout
    private lateinit var shell: MbShellBridge
    private lateinit var api: MbApiDispatcher
    private val aiRepository: AiRepository by lazy { AiRepository(applicationContext) }
    private val integrityReport by lazy { ApkIntegrity.check(applicationContext) }
    private var loginRequested = false

    private var pendingPick: ((String) -> Unit)? = null
    private var pendingChooser: ValueCallback<Array<Uri>>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // WebView 远程调试仅 debug 包开启（release 包关闭，防止线上被 chrome://inspect 附加）
        val debuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)
        requestedOrientation = if (isTablet()) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        captureSessionFromIntent(intent)

        val root = FrameLayout(this).apply {
            setBackgroundColor(0xFFFFFFFF.toInt())
            fitsSystemWindows = true
        }
        uiWebView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        tabContainer = FrameLayout(this).apply {
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(1, 1)
        }
        root.addView(uiWebView)
        root.addView(tabContainer)
        setContentView(root)

        api = MbApiDispatcher(applicationContext, aiRepository, {
            MbIntegrityState(integrityReport.ok, integrityReport.signatureSha256,
                integrityReport.apkSha256, integrityReport.warning)
        }) { channel, data ->
            shell.emit(channel, data)
        }
        val downloads = MbDownloads(applicationContext)
        val extensions = MbExtensions(applicationContext)
        shell = MbShellBridge(this, uiWebView, tabContainer, api) { integrityReport.ok }
        shell.tabs = MbTabManager(this, tabContainer, aiRepository, { integrityReport.ok },
            shell, downloads, extensions)
        // 严格顺序：WebSettings → WebViewClient/WebChromeClient → 最后 loadUrl
        shell.configureShellWebView()
        installShellChromeClient()
        shell.loadShellUi()
        shell.applyLayoutMode()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (handleBack()) return
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
            }
        })

        // 异步拉取云端 UI/插件/配置；失败静默回退内置资源，不触发完整性报警
        MbHotUpdate.fetchAsync(applicationContext) { bundle ->
            runCatching { shell.emit("ui-hot-update-ready", JSONObject(bundle).toString()) }
        }

        AndroidHeartbeat.start(applicationContext) { api.deviceId() }
    }

    /** 返回键：先关闭网页浮层/二级页，再让当前标签回退，最后回首页，仍无处可退才退出。 */
    private fun handleBack(): Boolean {
        if (shell.overlayOpen) {
            runOnUiThread { uiWebView.evaluateJavascript("window.MCBack && window.MCBack()", null) }
            return true
        }
        if (shell.tabs.goBackIfPossible()) return true
        if (!shell.homeVisible) {
            runOnUiThread { uiWebView.evaluateJavascript("window.MCBack && window.MCBack()", null) }
            return true
        }
        return false
    }

    /** shell 与标签页 WebView 共用的 JS 弹窗处理（标签页内 alert/confirm/prompt 不再静默无响应）。 */
    fun showJsAlert(message: String, result: JsResult) {
        runCatching {
            AlertDialog.Builder(this)
                .setMessage(message)
                .setPositiveButton("确定") { _, _ -> runCatching { result.confirm() } }
                .setOnCancelListener { runCatching { result.cancel() } }
                .show()
        }.onFailure { runCatching { result.cancel() } }
    }

    fun showJsConfirm(message: String, result: JsResult) {
        runCatching {
            AlertDialog.Builder(this)
                .setMessage(message)
                .setPositiveButton("确定") { _, _ -> runCatching { result.confirm() } }
                .setNegativeButton("取消") { _, _ -> runCatching { result.cancel() } }
                .setOnCancelListener { runCatching { result.cancel() } }
                .show()
        }.onFailure { runCatching { result.cancel() } }
    }

    fun showJsPrompt(message: String, defaultValue: String, result: JsPromptResult) {
        val input = android.widget.EditText(this).apply {
            setText(defaultValue)
            setSelection(text.length)
        }
        runCatching {
            AlertDialog.Builder(this)
                .setMessage(message)
                .setView(input)
                .setPositiveButton("确定") { _, _ -> runCatching { result.confirm(input.text.toString()) } }
                .setNegativeButton("取消") { _, _ -> runCatching { result.cancel() } }
                .setOnCancelListener { runCatching { result.cancel() } }
                .show()
        }.onFailure { runCatching { result.cancel() } }
    }

    /** shell 与标签页 WebView 共用的文件选择处理（扩展 ZIP 安装、上传等）。 */
    fun handleFileChooser(
        filePathCallback: ValueCallback<Array<Uri>>?, fileChooserParams: WebChromeClient.FileChooserParams?
    ): Boolean {
        pendingChooser?.let { runCatching { it.onReceiveValue(null) } }
        pendingChooser = filePathCallback
        val mimes = fileChooserParams?.acceptTypes?.filter { it.contains("/") }
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            if (!mimes.isNullOrEmpty()) {
                type = mimes.first()
                putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
            } else {
                type = "*/*"
            }
        }
        return try {
            @Suppress("DEPRECATION")
            startActivityForResult(intent, REQ_CHOOSER)
            true
        } catch (e: Exception) {
            pendingChooser = null
            runCatching { filePathCallback?.onReceiveValue(null) }
            false
        }
    }

    /** shell WebView 的 JS 弹窗与文件选择器，保证页面内 confirm/alert/input[type=file] 可用。 */
    private fun installShellChromeClient() {
        uiWebView.webChromeClient = object : WebChromeClient() {
            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                if (result == null) return false
                showJsAlert(message ?: "", result)
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                if (result == null) return false
                showJsConfirm(message ?: "", result)
                return true
            }

            override fun onJsPrompt(
                view: WebView?, url: String?, message: String?, defaultValue: String?, result: JsPromptResult?
            ): Boolean {
                if (result == null) return false
                showJsPrompt(message ?: "", defaultValue ?: "", result)
                return true
            }

            override fun onShowFileChooser(
                webView: WebView?, filePathCallback: ValueCallback<Array<Uri>>?, fileChooserParams: WebChromeClient.FileChooserParams?
            ): Boolean = handleFileChooser(filePathCallback, fileChooserParams)
        }
    }

    fun pickFileBlocking(accept: String): String {
        val latch = CountDownLatch(1)
        var result = ""
        runOnUiThread {
            if (pendingPick != null) { latch.countDown(); return@runOnUiThread }
            pendingPick = { json -> result = json; latch.countDown() }
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                val ext = accept.trim().trimStart('.')
                if (ext.isNotEmpty() && ext.all { it.isLetterOrDigit() }) {
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/json", "application/octet-stream"))
                }
            }
            try {
                @Suppress("DEPRECATION")
                startActivityForResult(intent, REQ_PICK)
            } catch (e: Exception) {
                pendingPick = null
                latch.countDown()
            }
        }
        latch.await(120, TimeUnit.SECONDS)
        return result
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_CHOOSER) {
            val cb = pendingChooser
            pendingChooser = null
            val uri = data?.data
            runCatching { cb?.onReceiveValue(if (resultCode == RESULT_OK && uri != null) arrayOf(uri) else null) }
            return
        }
        if (requestCode == REQ_PICK) {
            val cb = pendingPick
            pendingPick = null
            val uri = data?.data
            if (resultCode == RESULT_OK && uri != null && cb != null) {
                Thread {
                    val json = runCatching {
                        val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: ByteArray(0)
                        if (bytes.isEmpty() || bytes.size > 8 * 1024 * 1024) return@runCatching ""
                        JSONObject()
                            .put("name", queryDisplayName(uri))
                            .put("size", bytes.size)
                            .put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                            .toString()
                    }.getOrDefault("")
                    cb(json)
                }.start()
            } else cb?.invoke("")
            return
        }
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
    }

    private fun queryDisplayName(uri: Uri): String {
        var name = "file"
        var cursor: Cursor? = null
        try {
            cursor = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            if (cursor != null && cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) {
                    val v = cursor.getString(idx)
                    if (!v.isNullOrBlank()) name = v
                }
            }
        } catch (_: Exception) {
        } finally {
            runCatching { cursor?.close() }
        }
        return name.replace(Regex("[^A-Za-z0-9._\\-\\u4e00-\\u9fa5]"), "_").take(80)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureSessionFromIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        SiteRefresh.onForeground()
        shell.applyLayoutMode()
        AndroidHeartbeat.onForeground(applicationContext) { api.deviceId() }
    }

    override fun onPause() {
        runCatching { CookieManager.getInstance().flush() }
        super.onPause()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        requestedOrientation = if (isTablet()) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        shell.applyLayoutMode()
    }

    override fun onDestroy() {
        pendingChooser?.let { runCatching { it.onReceiveValue(null) } }
        pendingChooser = null
        pendingPick = null
        runCatching { shell.tabs.destroyAll() }
        super.onDestroy()
    }

    private fun isTablet(): Boolean =
        resources.configuration.smallestScreenWidthDp >= 600 ||
            resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE

    private fun captureSessionFromIntent(i: Intent?) {
        val data = i?.data ?: return
        if (!isTrustedCallbackUri(data.scheme, data.host, data.path)) return
        if (!loginRequested) return
        val token = data.getQueryParameter("session_token")?.trim().orEmpty()
        if (token.isEmpty()) return
        loginRequested = false
        Session.addAndSelect(token)
        SiteCookie.sync(token)
        shell.emit("open-in-webview", "\"${com.moonbazaar.helper.data.AppConfig.SITE_HOME_URL}\"")
    }

    fun openExternal(url: String) {
        runCatching {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, Uri.parse(url))
        }.onFailure {
            runCatching {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
    }

    companion object {
        private const val REQ_PICK = 4101
        private const val REQ_CHOOSER = 4102
    }
}
