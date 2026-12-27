# MoonBazaar Helper（Android）

MoonBazaar Helper 的 Android 客户端，包名 `com.moonbazaar.helper`，当前版本 `android-v1.0.2`。支持 Android 10（API 29）及以上。

## 架构

- **桌面同源 UI**：`app/src/main/assets/mbui/` 与桌面 v1.0.20 共用 `index.html` / `renderer.js` / `preload-inject.js`；通过 `android-bridge.js`、`android.css` 做手机/平板响应式适配。
- **原生桥接层**：`app/src/main/java/com/moonbazaar/helper/bridge/`
  - `MbShellBridge.kt`：桌面 shell 与原生能力的双向桥；
  - `MbTabManager.kt`：多标签独立 WebView（各自历史、Cookie、加载状态，切回不丢页面）；
  - `MbApiDispatcher.kt`：完整实现桌面 `window.api` 通道（配置、AI、模板、人设、被踢/问卷共享、历史、站点数据、多账号、封禁检测、邮件 IMAP/POP3/Exchange、完整性、更新检查、公告/赞助等）。
- **数据层**：`data/` 保留 Android Keystore 加密账号隔离、站点只读 API、AI 仓库、邮件助手、签名完整性校验与心跳统计。
- **布局**：手机竖屏为 Edge 风格底部导航 + 顶部多标签栏；平板（≥600dp 或横屏）自动请求横屏并呈现左侧边栏 + 顶部多标签栏 + 主内容区；两者共用同一套功能代码。

## 功能等价说明

- 内置浏览器与多标签：原生独立 WebView，支持新建/切换/关闭/前进后退/刷新/分屏。
- AI 答题与翻译：选区缓存、可拖动答案弹窗、插入/自动勾选；网页工具箱（缩放、暗色、系统字体、清遮罩、元素检查、复制文本、HTML 预览、题目提取、选项匹配）。
- 站点数据面板：账户、GC 余额、流水、邀请、提现、游戏房间；已移除质量分字段。
- 多账号与 Keystore 隔离、封禁前置提示、邮件助手（IMAP/POP3/Exchange）、主题、设置草稿/保存、完整性/签名校验与反破解、关于/更新检查、公告/赞助入口、游戏大厅入口。
- 桌面 exe 自动更新与便携版目录在 Android 无对应概念，等价实现为：检查 `/api/android/version` 并跳转官方 Release 安装；旧版覆盖安装保留应用私有数据，不做磁盘目录清理；后台自动抽奖默认关闭，仅保留手动参与游戏大厅。

## 构建与签名

正式签名只接受 `custom`，不回退示例证书；CI 强制校验证书指纹：

```bash
./gradlew :app:assembleArm64Release \
  -PsignMode=custom \
  -PversionCode=102 \
  -PversionName=1.0.2 \
  -PintegrityCheck=true
```

GitHub Actions（`.github/workflows/android-build.yml`）需要 Secrets：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS=moonbazaar`、`ANDROID_KEY_PASSWORD`。官方证书 SHA-256 指纹：

`6E:9E:81:EC:6C:A6:0D:85:0A:A4:9F:02:82:B5:0E:C6:1B:6D:A9:ED:9E:E0:46:9F:22:E9:E5:DC:DC:36:51:6B`

推送 `android-v*` 标签会创建独立 Android Release，输出 `app-arm64-release.apk`、`app-arm64-debug.apk`、`MANIFEST.txt`、`SHA256SUMS.txt`，不覆盖桌面端或其它 Android Release。
