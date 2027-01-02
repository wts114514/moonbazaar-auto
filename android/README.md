# MoonBazaar Helper（Android）

MoonBazaar Helper 的 Android 客户端，包名 `com.moonbazaar.helper`，应用名 `MoonBazaar Helper`，当前版本 `android-v1.0.8`。支持 Android 10（API 29）及以上。

## v1.0.8 更新

- **Android 心跳**：`AndroidHeartbeat` 改为直接 `POST /api/stats/heartbeat`（`X-Client: Android` + 正常 Android UA，请求体 deviceId / version / platform），启动、回到前台与每 6 小时定时上报；彻底移除桌面 HMAC / dailySecret 依赖；失败本地重试 3 次并写 `MbHeartbeat` 日志，不阻塞启动。
- **功能投票**：Chrome 风格菜单新增「功能投票」入口，走 `window.api.featureVotes` / `voteFeature` / `submitFeatureVote` 桥接（`feature-votes` / `feature-vote` / `feature-vote-submit` 通道）。

## v1.0.7 修复（登录页/响应式排版异常：左窄条 + 大字 + 右侧大片空白）

- **根因**：`renderer.js` 每个标签都常驻一个隐藏的 `.pane-split <mb-webview>`（单标签时 CSS `display:none`）。`android-bridge.js` 的 `splitWebview()` 无条件按 `.webview-wrapper.active .pane-split mb-webview` 查询并把它当作分屏副窗格上报，原生 `MbTabManager.setSplitPair` 照单全收 → 原生容器把整屏切成左右 50/50：左半显示主页面（物理宽度只有半屏，CSS 视口约 196px，移动端布局塌缩成窄竖条、文字被放大/换行、元素重叠），右半是未加载的空副窗格（白屏）。
- **修复**：
  - 页面侧 `splitWebview()` 只在 `.webview-wrapper.active.split` 且副窗格已设置非 `about:blank` 的 http(s) 地址时才返回；`syncViewport` 改为取整个 `.webview-wrapper.active` 的几何（单标签=整行，分屏=整行宽度，原生内部再左右 50/50）。
  - 原生 `MbTabManager.setSplitPair` 增加 `splitAllowed()`：仅 `smallestScreenWidthDp >= 600` 且横屏（平板横屏）才接受副窗格；手机竖屏无论 JS 传什么都保持单标签 `MATCH_PARENT`。
  - `WebSettings`：`useWideViewPort = true`、`loadWithOverviewMode = true`、`textZoom = 100`、`builtInZoomControls = false`、`displayZoomControls = false`，遵循页面 `<meta name="viewport" content="width=device-width, initial-scale=1">`，不强制缩放。
  - UA：默认使用 `WebSettings.getDefaultUserAgent(context)` 的 Android 移动 UA（忽略 renderer 传入的桌面 Windows UA），仅当用户开启「浏览器设置 → 桌面版网站」（`desktopUA`）时使用桌面 UA（对新标签页生效）。
  - 样式隔离复核：`android.css` / `mchrome.css` 只在 shell（`assets/mbui/index.html`）加载，不注入站点页面；`preload-inject.js` 只在 `mb_tool_zoom != 100` 时设置 `documentElement.style.zoom`，默认不修改页面 `html/body` 宽高、字号、transform。
- **测试**：`MbWebProbeTest` 新增 4 例 UA 选择测试；`tools/test-android-bridge.cjs` 新增单/分屏上报守卫 5 步断言（单标签/隐藏副窗格/`about:blank`/真分屏/退出分屏），并用 `tools/verify-android-v107.js` 做静态锚点与线上校验。

## v1.0.6 修复（真机白屏）

- **根因**：`android-bridge.js` 用 `customElements.define('webview', …)` 注册标签元素，而 Chromium Custom Elements 规范要求自定义元素名必须包含连字符，注册时抛 `SyntaxError` 并中断整个桥接脚本 —— 之后的 `window.__mcBridge`、视口同步循环与当前 WebView 上报全部没有执行，原生多标签 WebView 从未被创建/加载，只显示外壳里的空白占位与蓝色焦点框（地址栏回退标题「新标签页」、域名 `moonbazaar.xyz`）。
- **修复**：标签改为合法的 `mb-webview`（同步脚本把 `renderer.js` 的 `<webview>` 与 `querySelector('webview')`、`index.html` 的标签 CSS 统一改写为 `mb-webview`），自定义元素注册移到脚本末尾并包 try/catch；`exists` 任何异常都不再影响 `__mcBridge` 与视口同步。
- **覆盖区几何**：`MbShellBridge.setViewport` 原先把 CSS px 误除以 density，已改为乘以 density（`MbWebProbe.cssToPx`），原生覆盖区与网页区域精确对齐。
- **调试与失败兜底**：`MbTabManager` 在每个阶段写 `Log.d/w/e(TAG=MbWeb)`（URL、HTTP 状态、SSL 错误、`onConsoleMessage` JS 错误、`onPageFinished` 时 DOM 长度）；`onPageFinished` 后探测 DOM，正文为空且 HTML 极短时延时复检两次后判空白页上报失败页；`onReceivedError` 主框架失败显示失败页、子资源失败仅记录日志；`onReceivedHttpError`、`onReceivedSslError`、30 秒超时同样进入失败页（重试 / 系统浏览器 / 关闭）；主框架每次加载只上报一次失败。
- **网络配置**：保留 `INTERNET` 权限与 `network_security_config`（全局禁明文，仅放行 `moonbazaar.xyz` 及子域、`localhost`、`127.0.0.1`）；线上页面静态资源与登录跳转（`id.zlexq.com`）均为 HTTPS，无需放开第三方明文域名。
- **调试开关**：`WebView.setWebContentsDebuggingEnabled(true)` 仅在 debuggable 包（debug）开启，release 包保持关闭。
- **测试**：新增 `MbWebProbeTest`（空白页判定、CSS→物理像素换算）与 `tools/test-android-bridge.cjs`（按 Chromium 规则模拟 `customElements.define`，验证 `android-bridge.js` 不抛异常、`mb-webview` 注册、`registerWebview` / `loadWebview` / `setViewport` 调用链）。

## v1.0.5 修复

- **网页加载**：`networkSecurityConfig` 全局禁明文、仅放行 `moonbazaar.xyz` / `localhost` / `127.0.0.1`；标签 WebView 使用 `MIXED_CONTENT_ALWAYS_ALLOW`，按「配置 → 绑定 Client → 最后 loadUrl」初始化；新增 `onReceivedHttpError` / `onReceivedSslError` / 30 秒加载超时兜底并统一上报失败页；标签页补齐 JS 弹窗与文件选择；标题占位「加载中…」不再卡住。
- **扩展商店验签**：新增 `MbEcdsaVerifier`，兼容标准 / URL-safe（有无填充）base64、DER / P1363 签名、X.509 SPKI / 65 字节 raw 公钥；服务端 `signed_raw_b64` 改为标准 base64（兼容 v1.0.4 旧客户端）；新增 JVM 单元测试并接入 CI。
- **自备 API Key**：`ai-providers` 返回 15 家提供商（与桌面一致），`test-ai-custom` 真实直连测试，`ask-ai` 在 custom 模式下直连并在失败时回退云端；`aiApiKey` 仅以 Keystore AES-GCM 密文保存，`getConfig` 解密回填。
- **站点数据页滚动**：主体选择器修正为 `body > div.flex`（顶栏高度含安全区），页面滚动容器与 `main` 高度约束补齐，顶部不再被 fixed 顶栏遮挡。

## 架构

- **手机版 Chrome 风格外壳**：`app/src/main/assets/mbui/mchrome.js` / `mchrome.css` 重做 Android UI —— 顶部胶囊地址栏（主页 / 站点信息 + 标题 + 加载进度 / AI / 刷新 / 新建标签 / 标签数 / 菜单）、标签网格（页面缩略图预览 / 切换 / 关闭 / 新建）、底部圆角菜单面板（8 宫格 + 功能列表）、全屏二级页（历史 / 下载 / 书签 / 扩展管理 / 扩展商店 / 浏览器设置与 Profile）；平板（≥600dp 或横屏）自动切换为左侧标签栏 + 分屏工具。旧版外壳文件已全部移除。
- **桌面同源 UI**：`app/src/main/assets/mbui/` 与桌面 v1.0.22 共用 `index.html` / `renderer.js` / `preload-inject.js`；通过 `android-bridge.js`、`android.css` 把桌面 `window.api`（camelCase 与 `preload.js` 同名同参）与 `<mb-webview>`（桌面 `<webview>` 的 Android 等价标签）语义映射到原生实现。
- **云端 UI/插件/配置热更新**：`bridge/MbHotUpdate.kt` 异步拉取 `https://api.moonbazaar.de5.net/ui/android/manifest.json`，使用内置公钥做 ECDSA P-256 验签并逐文件校验 SHA-256 后缓存到应用私有目录；断网、验签失败或哈希不匹配时静默回退内置资源，不白屏、不崩溃、不触发完整性告警。云端仅下发公开 UI/主题 CSS/菜单配置/公告/插件清单，绝不下发凭据或核心算法。
- **原生桥接层**：`app/src/main/java/com/moonbazaar/helper/bridge/`
  - `MbShellBridge.kt`：桌面 shell 与原生能力的双向桥（回调统一走 `window.__mbNativeHooks`，base64 UTF-8 传输；快照 / 脚本执行 / 原生 Toast / 文件选择 / 浮层与返回键状态）；
  - `MbTabManager.kt`：多标签独立 WebView（各自历史、Cookie、加载状态，切回不丢页面；平板支持分屏；下载监听、加载进度/失败事件、扩展内容脚本注入）；
  - `MbApiDispatcher.kt`：完整实现桌面 `window.api` 通道（配置、AI、模板、人设、被踢/问卷共享、历史、站点数据、多账号、封禁检测、邮件 IMAP/POP3/Exchange、书签、下载、扩展、扩展商店、PRO 授权校验、浏览器 Profile、完整性、更新检查、公告/赞助等）；
  - `MbBookmarks.kt` / `MbDownloads.kt` / `MbExtensions.kt`：书签存储、系统 DownloadManager 下载队列、MV3 子集扩展策略（拒绝高危权限与敏感站点、ZIP 限额、按匹配规则注入内容脚本、开发者模式与本地文件夹安装）。
- **数据层**：`data/` 保留 Android Keystore 加密账号隔离、站点只读 API、AI 仓库、邮件助手、签名完整性校验与心跳统计。
- **布局**：冷启动默认打开 `https://moonbazaar.xyz/home`（可设置是否恢复上次标签页）；手机竖屏为 Chrome 风格地址栏 + 标签网格；平板（≥600dp 或横屏）请求横屏并呈现左侧标签栏 + 分屏。

## 功能等价说明

- 内置浏览器与多标签：原生独立 WebView，支持新建/切换/关闭/前进后退/刷新/分屏（平板左右 50/50）、各标签独立历史与状态。
- 书签 / 下载 / 扩展 / 扩展商店 / PRO 分层 / 多 Profile：书签与下载在 Android 使用应用私有存储与系统 DownloadManager；扩展支持 ZIP 与本地文件夹（MV3 子集，开发者模式），CRX 导入在 Android WebView 不可用；扩展商店清单 ECDSA 验签 + 包 SHA-256 校验，PRO 扩展由服务端返回 403 `PRO_REQUIRED`；`/api/license/verify` 与 `/api/pro/*` 由原生直连服务端校验；多 Profile 以独立 Cookie 隔离槽与 Keystore 会话联动（WebView 进程内 Cookie 无法像桌面 Electron partition 完全分区，属平台差异项）。
- AI 答题与翻译：选区缓存、可拖动答案弹窗、插入/自动勾选；网页工具箱（缩放、暗色、系统字体、清遮罩、元素检查、复制文本、HTML 预览、题目提取、选项匹配）。
- 站点数据面板：账户、GC 余额、流水、邀请、提现、游戏房间。
- 多账号与 Keystore 隔离、封禁前置提示、邮件助手（IMAP/POP3/Exchange）、主题、设置草稿/保存、完整性/签名校验与反破解、关于/更新检查、公告/赞助入口、游戏大厅入口。
- 桌面 exe 自动更新与便携版目录在 Android 无对应概念，等价实现为：检查 `/api/android/version` 并跳转官方 Release 安装；旧版覆盖安装保留应用私有数据，不做磁盘目录清理；后台自动抽奖默认关闭，仅保留手动参与游戏大厅。

## 可热更新与必须发版的范围

| 类别 | 方式 | 说明 |
|---|---|---|
| 主题 CSS、菜单按钮配置、公告、公开插件清单 | 云端热更新 | 经签名与 SHA-256 校验后缓存，断网回退内置 |
| 签名校验核心、Keystore 加密、卡密/授权算法、AI 核心逻辑、原生桥、网络凭据处理 | 必须发版 | 不通过云端下发，也不进入公开资源 |

## 构建与签名

正式签名只接受 `custom`，不回退示例证书；CI 强制校验证书指纹：

```bash
./gradlew :app:assembleArm64Release \
  -PsignMode=custom \
  -PversionCode=108 \
  -PversionName=1.0.8 \
  -PintegrityCheck=true
```

GitHub Actions（`.github/workflows/android-build.yml`）需要 Secrets：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS=moonbazaar`、`ANDROID_KEY_PASSWORD`。官方证书 SHA-256 指纹：

`73:E9:68:0E:74:90:C7:57:56:C4:1E:1A:B9:E3:C5:8A:46:46:94:14:95:A1:9B:D3:D3:BB:B4:DE:84:64:B6:12`

推送 `android-v*` 标签会创建独立 Android Release，输出 `app-arm64-release.apk`、`app-arm64-debug.apk`、`MANIFEST.txt`、`SHA256SUMS.txt`，不覆盖桌面端或其它 Android Release。
