# MoonBazaar Helper

MoonBazaar 问卷平台的 Windows 桌面辅助工具（Electron）。内置多标签浏览器，提供 AI 辅助答题、答案模板、被踢记录查询、问卷记录共享、回声洞、邮件申诉助手、成就与主题等功能，帮助用户更高效地完成问卷。

> 当前版本：桌面端 **v1.0.20**、Android **android-v1.0.1**（2026-12-26）

---

## Android 客户端

Android 客户端独立版本 `android-v1.0.1`，源码位于本仓 `android/`，使用包名 `com.moonbazaar.helper`、应用名 MoonBazaar Helper，桌面端风格控制台、右上角可拖动 AI 工具栏、WebView 选区缓存与 AI/翻译、Keystore 加密、多账号/封禁/站点数据/邮件助手、R8 与 v2/v3 正式签名。发行包通过独立 tag `android-v1.0.1` 发布，与桌面端 `v1.0.x` 完全隔离。

## 开源仓库

可公开的壳、UI 与示例模块已开源至 [wts114514/moonbazaar-helper](https://github.com/wts114514/moonbazaar-helper)。

**闭源部分**包括：Cloudflare Worker 与私有后台、核心答题注入脚本、卡密/签名/验签算法、自动更新同步密钥、IMAP/POP3/Exchange 邮件凭据处理、运行时完整性私有基线与 Fuses 配置、真实密钥/令牌/私有地址、安装包与 `latest.yml`。

> **品牌与商标声明**：代码按 [MIT](https://github.com/wts114514/moonbazaar-helper/blob/main/LICENSE) 开源，但 “MoonBazaar”“MoonBazaar Helper”“泓祈”等名称、Logo、图标、官方域名与发布渠道标识归作者保留；未经书面许可，不得将修改版/衍生版以相同或易混淆名称发布、冒充官方、用于商业分发或作为官方安装包分发；二次分发必须保留声明并明确标注非官方修改版。详见 [TRADEMARK.md](https://github.com/wts114514/moonbazaar-helper/blob/main/TRADEMARK.md)。

---

## 软件简介

MoonBazaar Helper 是一个面向 MoonBazaar 问卷用户的桌面客户端，基于 Electron 构建，支持 Windows 10 / 11（x64）。软件将问卷站点嵌入多标签浏览器，并在页面内注入轻量的辅助工具（AI 答题、答案模板、被踢记录上传等），同时提供设置、人设、主题、成就、历史记录等桌面端能力。

本软件为**第三方辅助工具**，与 MoonBazaar 官方无任何关联。

---

## 核心功能

- **AI 辅助答题**：选中题目文字后一键生成参考答案并插入输入框；支持内置云端 AI（免费用户每日 3 次，PRO 每日 100 次）与自备 API Key（智谱 GLM、DeepSeek、通义千问、Moonshot、OpenAI 等多家提供商）。
- **答案模板库**：保存常用答案（年龄、职业、收入等），答题时一键插入；支持多行模板、编辑与导入/导出。
- **多标签浏览器 + 分屏**：内置多标签页与左右分屏，可同时查看问卷与资料；支持网页访问历史与启动时还原上次页面。
- **被踢记录 / 问卷记录**：查询其他用户共享的被踢位置与问卷答案；做题被踢时可自动上传共享。
- **回声洞**：社区留言板，支持浏览、点赞、举报，PRO 用户可发布留言。
- **邮件申诉助手**：生成申诉邮件模板，配合内置浏览器发送给官方客服。
- **人设管理**：维护多套答题人设，AI 生成答案时自动参考，保持前后一致。
- **成就系统 / 主题**：完成问卷、赚取 GC、连续使用解锁成就；内置多款主题与自定义配色。
- **防封号细节**：代理 / VPN 检测与提醒、隐藏运气游戏、请求签名校验、自动清理非必要 Cookie。
- **桌面端体验**：开机自启、高价值问卷提醒、自动更新、首次使用引导、历史记录、快捷键（`Ctrl + /`）。

---

## 界面说明

主界面采用「左侧功能栏 + 右侧多标签浏览器」布局：

- **左侧侧边栏**：主页、被踢记录、问卷记录、回声洞、邮件助手、答案模板、成就、历史记录、使用教程、主题、激活 PRO、用户反馈、关于、设置。
- **右侧主区域**：多标签网页浏览器，支持新建/关闭标签、前进后退、刷新、地址栏、分屏；页面内选中文字会弹出「🤖 AI 帮我答」悬浮按钮，模板按钮可一键插入答案。
- **代理提示**：检测到代理 / VPN 时在右上角显示常驻徽标，点击可查看详情；启动时最多自动弹出一次提示，且不会阻塞输入。
- **启动还原**：上次退出时若保存了标签页，启动后在底部显示非阻塞提示条，可一键「还原」或「忽略」。

> 截图位于 [`docs/screenshots/`](docs/screenshots/)（主界面示例）。

---

## 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11（x64） |
| 内存 | 建议 4 GB 及以上 |
| 磁盘 | 安装包约 75 MB，安装后约 200 MB |
| 网络 | 需能访问 MoonBazaar 站点与 GitHub Releases（自动更新） |
| 其他 | 无需安装 Node.js / 浏览器 |

---

## 下载方式

### GitHub Releases（推荐）

前往 [Releases](https://github.com/wts114514/moonbazaar-auto/releases/latest) 下载最新版本安装包：

- `MoonBazaarHelper-Setup-<版本>.exe`（主安装包，NSIS 安装向导）
- `latest.yml`（自动更新描述文件，普通用户无需手动下载）

### 国内网盘镜像

访问 [https://pan.moonbazaar.de5.net/market](https://pan.moonbazaar.de5.net/market) 下载（适合 GitHub 访问较慢的用户）。

> 历史版本可在 Releases 页面按标签查看；请勿从非官方渠道下载，谨防假冒。

---

## 自动更新说明

- 软件启动约 5 秒后自动检查更新（可在「设置」中关闭「自动检查更新」）。
- 更新源为 GitHub Releases 的 `latest.yml`；检测到新版本后自动后台下载，下载完成后提示重启安装（`autoInstallOnAppQuit`）。
- 也可在「关于 / 设置」中手动检查更新。
- 若自动更新失败，可直接从 Releases 或网盘下载最新安装包覆盖安装，本地配置与数据会保留。

---

## 赞助支持

如果这个项目对你有帮助，欢迎通过爱发电支持开发：

👉 **https://ifdian.net/a/helper**

赞助完全自愿，不影响免费功能使用。

---

## 常见问题（FAQ）

**Q：如何激活 PRO 卡密？**
打开软件 → 左侧「激活 PRO」→ 输入卡密（`MB-XXXX-XXXX-XXXX`）→ 点击激活。支持向上升级，不支持降级。

**Q：AI 答题收费吗？**
内置云端 AI 免费用户每日 3 次、PRO 用户每日 100 次；也可以在设置中填写自己的 API Key 无限使用。

**Q：支持哪些系统？**
桌面端支持 Windows 10 / 11（x64）；Android 客户端（包名 `com.moonbazaar.helper`）独立版本 `android-v1.0.1`，源码位于本仓 `android/`，Release 使用独立 tag `android-v1.0.*`。

**Q：数据会上传到服务器吗？**
问卷答案、被踢记录等为可选上传共享；AI Key、人设、模板等敏感内容仅保存在本地，不上传服务器。Worker 端密钥只保存在 Cloudflare 环境变量中，不进入客户端或仓库。

**Q：启动后前几秒不能打字？**
v1.0.12 已修复：旧版本在启动还原标签页时使用同步 `confirm()` 弹窗，会阻塞渲染线程并抢走焦点。新版本改为底部非阻塞提示条，启动即可正常输入。

**Q：代理检测提示会影响使用吗？**
v1.0.11 起代理提示遮罩已改为点击穿透，仅提示不阻塞输入；未开启代理时不会弹出。

**Q：自动更新失败怎么办？**
手动从 [Releases](https://github.com/wts114514/moonbazaar-auto/releases/latest) 或 [网盘](https://pan.moonbazaar.de5.net/market) 下载最新安装包覆盖安装即可。

**Q：被误封了怎么办？**
使用内置「邮件助手」生成申诉邮件，通过内置浏览器登录后发送给官方客服。

**Q：换电脑后卡密能转移吗？**
每张卡密最多绑定 2 台设备，换设备请联系 `admin@moonbazaar.de5.net` 申请解绑。

---

## 反馈方式

- **GitHub Issues**：[提交 Bug](https://github.com/wts114514/moonbazaar-auto/issues/new?template=bug_report.yml) / [功能建议](https://github.com/wts114514/moonbazaar-auto/issues/new?template=feature_request.yml)
- **软件内反馈**：侧边栏「用户反馈」→ 跳转 GitHub Issues 或提交站内反馈
- **邮箱**：`admin@moonbazaar.de5.net`

反馈时请附上版本号、Windows 版本与问题复现步骤（请勿附带账号密码、API Key 等敏感信息）。

---

## 免责声明

- 本软件为**第三方辅助工具**，与 MoonBazaar 官方无任何关联。
- 请勿将本软件用于任何违法用途或违反 MoonBazaar 用户协议的行为。
- 用户因使用本软件导致的账号封禁、积分损失等后果由用户自行承担。
- 软件按「现状」提供，不附带任何明示或暗示的担保；作者不对因使用本软件造成的直接或间接损失负责。
- 请认准官方唯一域名 `moonbazaar.de5.net`，谨防钓鱼网站；不要在其他网站输入账号密码或卡密。

---

## 许可证

MIT License


---

## 功能投票 / Feature Votes

我们通过 GitHub Issues 的 `feature-vote` 标签收集新功能建议，桌面端与 Android 端侧边栏/菜单中的「功能投票」会同步展示该榜单。

### 如何提交建议

1. 先浏览[功能投票列表](https://github.com/wts114514/moonbazaar-auto/issues?q=is%3Aissue+label%3Afeature-vote) 或应用内「功能投票」页，确认没有重复建议。
2. 点击 [新建 Feature Vote Issue](https://github.com/wts114514/moonbazaar-auto/issues/new?template=feature_vote.yml&labels=feature-vote&title=%5BFeature+Vote%5D+) ，按模板填写标题与摘要。
3. 也可直接在桌面端 / Android 端「功能投票」页点击「提交新建议」，由应用代为创建 Issue；未登录 GitHub 也能在应用内投票。

### 规范

- 标题统一以 `[Feature Vote] ` 开头（4~80 字），摘要 5~500 字，说明使用场景与期望效果，不要重复提交。
- 投票：给 Issue 点 👍，或在应用内点击「投票」（每设备每条建议只能投一次，每日有上限）。
- 状态标签：`feature-vote`（参与投票）、`status:planned`（计划中）、`status:in-progress`（开发中）、`status:done`（已完成）、`status:wontfix`（暂不采纳）。状态也可由后台管理同步展示。
- Bug 请使用 [Bug 模板](https://github.com/wts114514/moonbazaar-auto/issues/new?template=bug_report.yml)。
