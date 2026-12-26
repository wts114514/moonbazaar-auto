package com.moonbazaar.helper.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moonbazaar.helper.data.Account
import com.moonbazaar.helper.data.AiRepository
import com.moonbazaar.helper.data.AndroidHeartbeat
import com.moonbazaar.helper.data.ApkIntegrity
import com.moonbazaar.helper.data.MailHelper
import com.moonbazaar.helper.data.MailMessage
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private enum class HubSection(val label: String) {
    Site("站点数据"), Accounts("账号"), Templates("模板"), Personas("人设"),
    Shared("被踢/历史"), Mail("邮件助手"), Settings("设置"), About("关于/更新")
}

/**
 * 桌面端风格控制台：卡片式信息架构、深色/浅色主题、抽屉式分区导航。
 * 全部数据与设置保存在本机；云端接口不存在时自动本地兜底。
 */
@Composable
fun DesktopHubScreen(
    vm: MainViewModel,
    aiRepo: AiRepository?,
    darkTheme: Boolean,
    onToggleTheme: (Boolean) -> Unit,
    onOpenSurvey: () -> Unit,
    onOpenAiConfig: () -> Unit,
    onStartLogin: () -> Unit,
    integrityWarning: String = ""
) {
    var section by remember { mutableStateOf(HubSection.Site) }
    val scroll = rememberScrollState()
    val ctx = LocalContext.current
    val accounts by vm.accounts.collectAsState()
    val currentKey by vm.currentKey.collectAsState()
    val ban by vm.ban.collectAsState()
    val home by vm.home.collectAsState()

    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)
            .verticalScroll(scroll).padding(14.dp)
    ) {
        HeaderCard(
            title = "MoonBazaar Helper",
            subtitle = "Android v1.0.1 · ${AndroidHeartbeat.PLATFORM} · com.moonbazaar.helper",
            darkTheme = darkTheme,
            onToggleTheme = onToggleTheme
        )
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            HubSection.entries.take(4).forEach { s ->
                FilterChip(selected = section == s, onClick = { section = s },
                    label = { Text(s.label, fontSize = 12.sp) })
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            HubSection.entries.drop(4).forEach { s ->
                FilterChip(selected = section == s, onClick = { section = s },
                    label = { Text(s.label, fontSize = 12.sp) })
            }
        }
        Spacer(Modifier.height(12.dp))

        if (ban.banned) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFEE2E2)), shape = RoundedCornerShape(12.dp)) {
                Text("⛔ 账号已被封禁：${ban.reason.ifBlank { "未提供原因" }}。网络层已前置拦截站点请求，请切换账号或申诉。",
                    Modifier.padding(14.dp), color = Color(0xFF991B1B), fontSize = 13.sp)
            }
            Spacer(Modifier.height(10.dp))
        }
        if (integrityWarning.isNotBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF3C7)), shape = RoundedCornerShape(12.dp)) {
                Text("⚠️ $integrityWarning", Modifier.padding(14.dp), color = Color(0xFF92400E), fontSize = 13.sp)
            }
            Spacer(Modifier.height(10.dp))
        }

        when (section) {
            HubSection.Site -> SiteSection(vm, home.gc, home.account, onOpenSurvey, onStartLogin)
            HubSection.Accounts -> AccountsSection(vm, accounts, currentKey.orEmpty(), onStartLogin)
            HubSection.Templates -> TemplatesSection(aiRepo)
            HubSection.Personas -> PersonasSection(aiRepo)
            HubSection.Shared -> SharedSection(aiRepo, vm)
            HubSection.Mail -> MailSection(ctx)
            HubSection.Settings -> SettingsSection(aiRepo, darkTheme, onToggleTheme, onOpenAiConfig)
            HubSection.About -> AboutSection(ctx, integrityWarning)
        }
    }
}

@Composable
private fun HeaderCard(title: String, subtitle: String, darkTheme: Boolean, onToggleTheme: (Boolean) -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF154963)), shape = RoundedCornerShape(14.dp)) {
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text(subtitle, color = Color(0xFFBFD7EA), fontSize = 11.sp)
            }
            Switch(checked = darkTheme, onCheckedChange = onToggleTheme)
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(14.dp)) {
            Text(title, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Spacer(Modifier.height(8.dp))
            content()
        }
    }
}

@Composable
private fun SiteSection(
    vm: MainViewModel, gc: String, account: AccountInfo,
    onOpenSurvey: () -> Unit, onStartLogin: () -> Unit
) {
    SectionCard("账户状态 / GC 余额 / 地区") {
        Text("账号：${account.username.ifBlank { "未登录" }} · UID ${account.uid.ifBlank { "—" }}")
        Text("GC 余额：$gc · 状态：${account.status.ifBlank { "—" }}")
        if (account.isBanned) Text("封禁原因：${account.banReason}", color = Color(0xFFDC2626))
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { vm.reloadAll() }) { Text("刷新数据") }
            OutlinedButton(onClick = onOpenSurvey) { Text("问卷列表") }
            OutlinedButton(onClick = onStartLogin) { Text("登录") }
        }
    }
    Spacer(Modifier.height(10.dp))
    SectionCard("交易流水 / 邀请 / 提现 / 游戏房间") {
        val tx by vm.tx.collectAsState()
                val referral by vm.referral.collectAsState()
        val lottery by vm.lottery.collectAsState()
        Text("流水：${tx.records.size} / ${tx.total} 条 · 提现与余额详见「提现」页")
        Text("邀请：${referral.totalInvites} 人 · 自定义链接：${referral.customLink.ifBlank { referral.uidLink }}")
        Text("游戏房间：${lottery.room?.let { "${it.currentPlayers}/${it.maxPlayers} · 奖池 ${it.prizeGc} GC" } ?: "—"}")
        Spacer(Modifier.height(6.dp))
        OutlinedButton(onClick = { vm.loadTransactions(); vm.loadReferral(); vm.loadLottery() }) { Text("重新拉取") }
    }
}

@Composable
private fun AccountsSection(vm: MainViewModel, accounts: List<Account>, currentKey: String, onStartLogin: () -> Unit) {
    SectionCard("多账号登录与隔离（凭据本地加密）") {
        accounts.forEach { a ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(a.displayName, fontWeight = FontWeight.Bold)
                    if (a.uid.isNotBlank()) Text("UID ${a.uid}", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                }
                if (a.key == currentKey) Text("当前", color = Color(0xFF15803D), fontSize = 12.sp)
                else OutlinedButton(onClick = { vm.switchAccount(a.key) }) { Text("切换") }
            }
            HorizontalDivider()
        }
        Spacer(Modifier.height(8.dp))
        Button(onClick = onStartLogin) { Text("＋ 添加账号") }
    }
}

@Composable
private fun TemplatesSection(aiRepo: AiRepository?) {
    var raw by remember { mutableStateOf(aiRepo?.getTemplates() ?: "[]") }
    var title by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }
    val items = remember(raw) {
        runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { i ->
                val o = arr.optJSONObject(i)
                val c = o?.optString("content", "") ?: arr.optString(i)
                val t = o?.optString("title", "").orEmpty().ifBlank { c.lineSequence().firstOrNull().orEmpty().take(30) }
                Pair(t.ifBlank { "未命名模板" }, c)
            }
        }.getOrDefault(emptyList())
    }
    SectionCard("答案模板（新建 / 编辑 / 删除 / 插入）") {
        items.forEachIndexed { i, (t, c) ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(t, fontWeight = FontWeight.Bold)
                    Text(c.take(80), fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                }
                TextButton(onClick = {
                    title = t; content = c
                    val arr = JSONArray(raw); arr.remove(i); raw = arr.toString(); aiRepo?.setTemplates(raw)
                }) { Text("删除") }
            }
            HorizontalDivider()
        }
        Spacer(Modifier.height(6.dp))
        OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("模板标题") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = content, onValueChange = { content = it }, label = { Text("模板内容（可多行）") }, modifier = Modifier.fillMaxWidth(), minLines = 3)
        Button(onClick = {
            if (content.isBlank()) return@Button
            val arr = runCatching { JSONArray(raw) }.getOrDefault(JSONArray())
            arr.put(JSONObject().put("title", title.ifBlank { content.lineSequence().firstOrNull().orEmpty().take(30) }).put("content", content))
            raw = arr.toString(); aiRepo?.setTemplates(raw); title = ""; content = ""
        }) { Text("保存模板") }
    }
}

@Composable
private fun PersonasSection(aiRepo: AiRepository?) {
    var idx by remember { mutableIntStateOf(0) }
    val names = listOf("理性客观", "亲和自然", "简洁干练")
    val defaults = listOf(
        "回答保持客观、前后一致，不夸张。",
        "语气友好自然，像普通人聊天，细节真实。",
        "只给最短明确答案，不解释。"
    )
    var texts by remember { mutableStateOf(aiRepo?.getPersona() ?: "") }
    SectionCard("三个人设（AI 答题保持一致）") {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            names.forEachIndexed { i, n -> FilterChip(selected = idx == i, onClick = { idx = i }, label = { Text(n) }) }
        }
        Spacer(Modifier.height(6.dp))
        OutlinedTextField(value = texts, onValueChange = { texts = it }, label = { Text("当前人设内容") }, minLines = 3, modifier = Modifier.fillMaxWidth())
        Button(onClick = {
            aiRepo?.setPersona(listOf(texts.ifBlank { defaults[0] }, defaults[1], defaults[2])[idx])
        }) { Text("保存人设") }
    }
}

@Composable
private fun SharedSection(aiRepo: AiRepository?, vm: MainViewModel) {
    var code by remember { mutableStateOf("") }
    var result by remember { mutableStateOf("尚未查询") }
    SectionCard("被踢位置 / 问卷答案共享 / 问卷历史") {
        OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("问卷编号") }, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = {
                if (code.isBlank()) { result = "请输入问卷编号"; return@Button }
                val exec = Executors.newSingleThreadExecutor()
                exec.execute {
                    val text = runCatching {
                        val req = Request.Builder().url("https://api.moonbazaar.de5.net/api/survey/kickout-stats?code=$code")
                            .header("X-Client", "Android").get().build()
                        OkHttpClient().newCall(req).execute().use { r -> "${r.code} ${r.body?.string().orEmpty().take(400)}" }
                    }.getOrDefault("查询失败，已使用本地共享记录：${aiRepo?.getKickouts()?.take(120) ?: "无"}")
                    result = text
                }
                exec.shutdown()
            }) { Text("查询共享") }
            OutlinedButton(onClick = { result = aiRepo?.getKickouts()?.take(400) ?: "本地暂无记录" }) { Text("本地共享") }
        }
        Text(result, fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun MailSection(ctx: Context) {
    var protocol by remember { mutableStateOf("IMAP") }
    var host by remember { mutableStateOf("") }
    var port by remember { mutableStateOf("993") }
    var user by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("凭据仅用 Android Keystore 加密保存，不上传") }
    val accounts = remember { mutableStateOf(MailHelper.list(ctx)) }
    SectionCard("邮件助手（IMAP / POP3 / Exchange）") {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("IMAP", "POP3", "EXCHANGE").forEach { p ->
                FilterChip(selected = protocol == p, onClick = { protocol = p }, label = { Text(p) })
            }
        }
        OutlinedTextField(value = host, onValueChange = { host = it }, label = { Text("服务器") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = port, onValueChange = { port = it }, label = { Text("端口") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = user, onValueChange = { user = it }, label = { Text("用户名") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("邮箱") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = pass, onValueChange = { pass = it }, label = { Text("密码/授权码（加密保存）") }, modifier = Modifier.fillMaxWidth())
        Button(onClick = {
            if (host.isBlank() || pass.isBlank()) { status = "请填写服务器与密码"; return@Button }
            MailHelper.save(ctx, protocol, host, port.toIntOrNull() ?: 993, user, email, true, pass)
            accounts.value = MailHelper.list(ctx); pass = ""; status = "已加密保存"
        }) { Text("保存账号") }
        accounts.value.forEach { a ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(a.safeSummary(), Modifier.weight(1f), fontSize = 12.sp)
                TextButton(onClick = {
                    MailHelper.fetchAsync(ctx, a.id, 10) { res ->
                        status = res.fold(
                            onSuccess = { msgs: List<MailMessage> -> "收件箱 ${msgs.size} 封：" + msgs.joinToString(" | ") { "${it.subject} ← ${it.from}" } },
                            onFailure = { "拉取失败：${it.message}" }
                        )
                    }
                }) { Text("拉取") }
                TextButton(onClick = { MailHelper.delete(ctx, a.id); accounts.value = MailHelper.list(ctx) }) { Text("删除") }
            }
        }
        Text(status, fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun SettingsSection(aiRepo: AiRepository?, darkTheme: Boolean, onToggleTheme: (Boolean) -> Unit, onOpenAiConfig: () -> Unit) {
    var toolbar by remember { mutableStateOf("float") }
    SectionCard("主题 / 工具栏 / AI 配置") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("深色主题", Modifier.weight(1f)); Switch(checked = darkTheme, onCheckedChange = onToggleTheme)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilterChip(selected = toolbar == "float", onClick = { toolbar = "float" }, label = { Text("新版自由悬浮") })
            FilterChip(selected = toolbar == "list", onClick = { toolbar = "list" }, label = { Text("旧版列表") })
        }
        Spacer(Modifier.height(6.dp))
        OutlinedButton(onClick = onOpenAiConfig) { Text("云端 / 自备 API Key 配置（Keystore 加密）") }
        Text("自备 Key 状态：${if (aiRepo?.apiKeyConfigured() == true) "已配置" else "未配置"}", fontSize = 12.sp)
    }
}

@Composable
private fun AboutSection(ctx: Context, integrityWarning: String) {
    val report = remember { ApkIntegrity.check(ctx) }
    var versionInfo by remember { mutableStateOf("android-v1.0.1") }
    SectionCard("关于 / 版本 / 完整性") {
        Text("包名：com.moonbazaar.helper\n版本：android-v1.0.1\n签名证书：${report.signatureSha256.take(32)}…")
        Text("APK SHA-256：${report.apkSha256}", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
        Text("完整性：${if (report.ok) "通过" else "异常（仅告警不锁死）"}${if (integrityWarning.isNotBlank()) " · $integrityWarning" else ""}",
            fontSize = 12.sp, color = if (report.ok) Color(0xFF15803D) else Color(0xFFB91C1C))
        Spacer(Modifier.height(6.dp))
        Button(onClick = {
            val exec = Executors.newSingleThreadExecutor()
            exec.execute {
                versionInfo = runCatching {
                    val req = Request.Builder().url("https://api.moonbazaar.de5.net/api/android/version")
                        .header("X-Client", "Android").get().build()
                    OkHttpClient.Builder().connectTimeout(8, TimeUnit.SECONDS).build().newCall(req).execute().use { r ->
                        JSONObject(r.body?.string().orEmpty()).optString("version", "android-v1.0.1")
                    }
                }.getOrDefault("检查失败，请稍后重试")
            }
            exec.shutdown()
        }) { Text("检查更新") }
        Text("最新版本：$versionInfo", fontSize = 12.sp)
        Spacer(Modifier.height(6.dp))
        Text("公告 / 赞助入口：https://github.com/wts114514/moonbazaar-auto", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
        Text("开源声明：代码按仓库许可证开源；名称、Logo、图标、官方域名与发布渠道归作者保留，详见 TRADEMARK.md。",
            fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
    }
}
