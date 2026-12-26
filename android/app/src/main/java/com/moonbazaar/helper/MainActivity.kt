package com.moonbazaar.helper

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabsIntent
import androidx.lifecycle.lifecycleScope
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.moonbazaar.helper.data.AiRepository
import com.moonbazaar.helper.data.AndroidHeartbeat
import com.moonbazaar.helper.data.ApkIntegrity
import com.moonbazaar.helper.data.AppConfig
import com.moonbazaar.helper.data.Session
import com.moonbazaar.helper.data.SiteCookie
import com.moonbazaar.helper.data.SiteRefresh
import com.moonbazaar.helper.data.isTrustedCallbackUri
import com.moonbazaar.helper.ui.MainViewModel
import com.moonbazaar.helper.ui.MoonApp
import com.moonbazaar.helper.ui.WebLoginScreen
import com.moonbazaar.helper.ui.theme.MyApplicationTheme
import kotlinx.coroutines.launch
import java.util.UUID

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels()
    private val aiRepository: AiRepository by lazy { AiRepository(applicationContext) }
    private val integrityReport by lazy { ApkIntegrity.check(applicationContext) }

    /**
     * 只有在本进程内主动点过「登录 / 添加账号」，才接受登录回调。
     *
     * 作用：防止外部应用用 `adb shell am start -a android.intent.action.VIEW -d "mnb://auth/callback?session_token=xxx"`
     * 把任意令牌注入进来；同时让回调令牌具有「一次性」语义——被消费后必须重新发起登录才会再次接受。
     */
    private var loginRequested = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // 隐藏顶部状态栏；内容仍按刘海安全区排版，避免被相机开孔遮挡。
        WindowCompat.getInsetsController(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.statusBars())
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        // Still accept a deep link that carries a token (defensive).
        captureSessionFromIntent(intent)
        // 心跳带 X-Client: Android / platform=Android / app_version=android-v1.0.1
        AndroidHeartbeat.start(applicationContext) {
            val p = getSharedPreferences("mb_device", Context.MODE_PRIVATE)
            var id = p.getString("device_id", "")
            if (id.isNullOrBlank()) {
                id = "android-" + UUID.randomUUID().toString().replace("-", "").take(16)
                p.edit().putString("device_id", id).apply()
            }
            id
        }

        setContent {
            Root()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureSessionFromIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        // 每次打开/切回前台：后台访问一次官网 /home，取回新的 zlex_token 与 PHPSESSID。
        SiteRefresh.onForeground()
    }

    override fun onPause() {
        // 把内存里的 Cookie 立刻同步到磁盘，避免进程被杀后丢失登录态。
        runCatching { CookieManager.getInstance().flush() }
        super.onPause()
    }

    @Composable
    private fun Root() {
        var showLogin by remember { mutableStateOf(false) }
        val prefs = getSharedPreferences("mb_theme", Context.MODE_PRIVATE)
        var darkTheme by remember { mutableStateOf(prefs.getBoolean("dark", false)) }
        val onToggleTheme: (Boolean) -> Unit = { v ->
            darkTheme = v
            prefs.edit().putBoolean("dark", v).apply()
        }

        MyApplicationTheme(darkTheme = darkTheme) {
            Box(
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.displayCutout)
            ) {
                // 登录页不要叠加在主界面之上：叠加时原生 WebView 首帧会铺满整个窗口，
                // 把顶栏盖住，直到页面加载完成才恢复。改成互斥渲染后，顶栏第一帧就在。
                if (showLogin) {
                    WebLoginScreen(
                        startUrl = AppConfig.SITE_LOGIN_URL,
                        onLoggedIn = { cookies ->
                            // 官网登录成功：把整串 Cookie 存成账号，直接进入主界面
                            showLogin = false
                            loginRequested = false
                            val acct = Session.addSiteAccount(cookies)
                            if (acct == null) {
                                viewModel.refreshAuthState()
                            } else {
                                Session.selectByKey(acct.key)
                                viewModel.refreshAuthState()
                                viewModel.reloadAll()
                            }
                        },
                        onClose = {
                            showLogin = false
                            loginRequested = false
                        }
                    )
                } else {
                    MoonApp(
                        vm = viewModel,
                        aiRepo = aiRepository,
                        darkTheme = darkTheme,
                        onToggleTheme = onToggleTheme,
                        integrityWarning = integrityReport.warning,
                        aiAllowed = { integrityReport.ok },
                        openUrl = ::openExternal,
                        onStartLogin = {
                            // 标记登录已发起，登录回调才会被接受
                            loginRequested = true
                            showLogin = true
                        }
                    )
                }
            }
        }
    }

    private fun captureSessionFromIntent(i: Intent?) {
        val data = i?.data ?: return
        // 必须与 AndroidManifest 登记的 scheme / host / path 完全一致，否则直接忽略
        if (!isTrustedCallbackUri(data.scheme, data.host, data.path)) return
        // 未在本进程发起过登录时，一律不接受外部传入的令牌
        if (!loginRequested) return
        val token = data.getQueryParameter("session_token")?.trim().orEmpty()
        if (token.isEmpty()) return

        // 消费掉本次登录状态，使同一回调无法被重放
        loginRequested = false
        Session.addAndSelect(token)
        lifecycleScope.launch { SiteRefresh.refresh(minGapMs = 0L) }
        SiteCookie.sync()
        viewModel.refreshAuthState()
        viewModel.reloadAll()
    }

    private fun openExternal(url: String) {
        try {
            CustomTabsIntent.Builder().setShowTitle(true).build()
                .launchUrl(this, Uri.parse(url))
        } catch (_: Exception) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }
}
