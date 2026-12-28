# MoonBazaar Helper（Android）

MoonBazaar Helper 的 Android 客户端，包名 `com.moonbazaar.helper`，当前版本 `android-v1.0.3`。支持 Android 10（API 29）及以上。

## 架构

- **Edge 移动端风格外壳**：`app/src/main/assets/mbui/edge.css` 与 `edge.js` 实现顶部地址栏、左上「AI」按钮、右下三条杠底部圆角菜单、MoonBazaar 账号卡片与 12 个功能入口；手机竖屏与平板横屏共用同一套功能代码，仅做响应式布局切换。
- **桌面同源 UI**：`app/src/main/assets/mbui/` 与桌面 v1.0.20 共用 `index.html` / `renderer.js` / `preload-inject.js`；通过 `android-bridge.js`、`android.css` 承载原生 WebView 与完整功能页。
- **云端 UI/插件/配置热更新**：`bridge/MbHotUpdate.kt` 异步拉取 `https://api.moonbazaar.de5.net/ui/android/manifest.json`，使用内置公钥做 ECDSA P-256 验签并逐文件校验 SHA-256 后缓存到应用私有目录；断网、验签失败或哈希不匹配时静默回退内置资源，不白屏、不崩溃、不触发完整性告警。云端仅下发公开 UI/主题 CSS/菜单配置/公告/插件清单，绝不下发凭据或核心算法。
- **原生桥接层**：`app/src/main/java/com/moonbazaar/helper/bridge/`
  - `MbShellBridge.kt`：桌面 shell 与原生能力的双向桥；
  - `MbTabManager.kt`：多标签独立 WebView（各自历史、Cookie、加载状态，切回不丢页面；平板支持分屏、交换、最大化、关闭窗格）；
  - `MbApiDispatcher.kt`：完整实现桌面 `window.api` 通道（配置、AI、模板、人设、被踢/问卷共享、历史、站点数据、多账号、封禁检测、邮件 IMAP/POP3/Exchange、完整性、更新检查、公告/赞助等）。
- **数据层**：`data/` 保留 Android Keystore 加密账号隔离、站点只读 API、AI 仓库、邮件助手、签名完整性校验与心跳统计。
- **布局**：冷启动默认直接打开 `https://moonbazaar.xyz/home`；手机竖屏为 Edge 地址栏 + 底部标签栏；平板（≥600dp 或横屏）自动请求横屏并呈现左侧边栏 + 顶部多标签栏 + 分屏窗格。

## 功能等价说明

- 内置浏览器与多标签：原生独立 WebView，支持新建/切换/关闭/前进后退/刷新/分屏、各标签独立历史与状态。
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
  -PversionCode=103 \
  -PversionName=1.0.3 \
  -PintegrityCheck=true
```

GitHub Actions（`.github/workflows/android-build.yml`）需要 Secrets：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS=moonbazaar`、`ANDROID_KEY_PASSWORD`。官方证书 SHA-256 指纹：

`6E:9E:81:EC:6C:A6:0D:85:0A:A4:9F:02:82:B5:0E:C6:1B:6D:A9:ED:9E:E0:46:9F:22:E9:E5:DC:DC:36:51:6B`

推送 `android-v*` 标签会创建独立 Android Release，输出 `app-arm64-release.apk`、`app-arm64-debug.apk`、`MANIFEST.txt`、`SHA256SUMS.txt`，不覆盖桌面端或其它 Android Release。
