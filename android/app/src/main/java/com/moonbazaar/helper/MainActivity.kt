package com.moonbazaar.helper

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.browser.customtabs.CustomTabsIntent
import com.moonbazaar.helper.bridge.MbApiDispatcher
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

/**
 * MoonBazaar Helper Android 主入口。
 *
 * 手机与平板共用同一套桌面同源 UI（assets/mbui）与功能代码，仅通过响应式布局与屏幕方向切换。
 * 原生壳负责：多标签独立 WebView 管理、Keystore 加密、站点 API、AI、邮件、完整性与心跳。
 */
class MainActivity : ComponentActivity() {

    private lateinit var uiWebView: WebView
    private lateinit var tabContainer: FrameLayout
    private lateinit var shell: MbShellBridge
    private val aiRepository: AiRepository by lazy { AiRepository(applicationContext) }
    private val integrityReport by lazy { ApkIntegrity.check(applicationContext) }
    private var loginRequested = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = if (isTablet()) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        captureSessionFromIntent(intent)

        val root = FrameLayout(this).apply {
            setBackgroundColor(0xFFF2F6FB.toInt())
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

        val api = MbApiDispatcher(applicationContext, aiRepository, {
            MbIntegrityState(integrityReport.ok, integrityReport.signatureSha256,
                integrityReport.apkSha256, integrityReport.warning)
        }) { channel, data ->
            shell.emit(channel, data)
        }
        shell = MbShellBridge(this, uiWebView, tabContainer, api) { integrityReport.ok }
        shell.tabs = MbTabManager(applicationContext, tabContainer, aiRepository, { integrityReport.ok }, shell)
        shell.configureShellWebView()
        shell.applyLayoutMode()

        // 异步拉取云端 UI/插件/配置；失败静默回退内置资源，不触发完整性报警
        MbHotUpdate.fetchAsync(applicationContext) { bundle ->
            runCatching { shell.emit("ui-hot-update-ready", org.json.JSONObject(bundle).toString()) }
        }

        AndroidHeartbeat.start(applicationContext) { api.deviceId() }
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

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (shell.tabs.goBackIfPossible()) return
        super.onBackPressed()
    }

    override fun onDestroy() {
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
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
