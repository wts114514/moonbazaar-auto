package com.moonbazaar.helper.data

import android.content.Context
import okhttp3.Credentials
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.Socket
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLSocketFactory

/**
 * 邮件助手（IMAP / POP3 / Exchange EWS）：凭据用 Android Keystore 加密本地保存，不上传。
 * 拉取结果只保留在本机，不写入日志。
 */
data class MailAccount(
    val id: String,
    val protocol: String,   // IMAP / POP3 / EXCHANGE
    val host: String,
    val port: Int,
    val user: String,
    val email: String,
    val ssl: Boolean,
    val passwordEncrypted: String = ""
) {
    fun safeSummary(): String = "$protocol · $email · $host:$port"
}

data class MailMessage(
    val from: String = "",
    val subject: String = "",
    val date: String = "",
    val preview: String = ""
)

object MailHelper {
    private const val PREFS = "mb_mail_accounts"
    private const val KEY_LIST = "accounts_json"
    private val executor = Executors.newSingleThreadExecutor()
    private val http = OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build()

    fun list(context: Context): List<MailAccount> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LIST, "[]") ?: "[]"
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                MailAccount(
                    id = o.optString("id"), protocol = o.optString("protocol").uppercase(),
                    host = o.optString("host"), port = o.optInt("port", 993),
                    user = o.optString("user"), email = o.optString("email"),
                    ssl = o.optBoolean("ssl", true),
                    passwordEncrypted = o.optString("passwordEncrypted")
                )
            }
        }.getOrDefault(emptyList())
    }

    fun save(context: Context, protocol: String, host: String, port: Int, user: String, email: String, ssl: Boolean, password: String): MailAccount {
        val acct = MailAccount(
            id = UUID.randomUUID().toString().take(8),
            protocol = protocol.uppercase(), host = host.trim(), port = port,
            user = user.trim(), email = email.trim(), ssl = ssl,
            passwordEncrypted = KeyVault.encrypt(password)
        )
        val list = list(context).toMutableList().apply { add(acct) }
        persist(context, list)
        return acct
    }

    fun delete(context: Context, id: String) {
        persist(context, list(context).filterNot { it.id == id })
    }

    private fun persist(context: Context, list: List<MailAccount>) {
        val arr = JSONArray()
        for (a in list) arr.put(JSONObject().apply {
            put("id", a.id); put("protocol", a.protocol); put("host", a.host); put("port", a.port)
            put("user", a.user); put("email", a.email); put("ssl", a.ssl); put("passwordEncrypted", a.passwordEncrypted)
        })
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_LIST, arr.toString()).apply()
    }

    fun fetchAsync(context: Context, accountId: String, limit: Int, onResult: (Result<List<MailMessage>>) -> Unit) {
        executor.execute {
            val acct = list(context).firstOrNull { it.id == accountId }
            if (acct == null) { onResult(Result.failure(IllegalStateException("邮件账号不存在"))); return@execute }
            val pass = KeyVault.decrypt(acct.passwordEncrypted)
            if (pass == null) { onResult(Result.failure(IllegalStateException("凭据解密失败，请重新保存账号"))); return@execute }
            onResult(runCatching { fetch(acct, pass, limit) })
        }
    }

    private fun fetch(acct: MailAccount, pass: String, limit: Int): List<MailMessage> = when (acct.protocol) {
        "IMAP" -> fetchImap(acct, pass, limit)
        "POP3" -> fetchPop3(acct, pass, limit)
        "EXCHANGE" -> fetchExchange(acct, pass, limit)
        else -> throw IllegalStateException("不支持的协议：${acct.protocol}")
    }

    private fun openSocket(host: String, port: Int, ssl: Boolean): Socket {
        val s = if (ssl) (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(host, port)
        else Socket(host, port)
        s.soTimeout = 15000
        return s
    }

    private fun fetchImap(acct: MailAccount, pass: String, limit: Int): List<MailMessage> {
        openSocket(acct.host, acct.port, acct.ssl).use { sock ->
            val reader = BufferedReader(InputStreamReader(sock.getInputStream(), Charsets.UTF_8))
            val writer = OutputStreamWriter(sock.getOutputStream(), Charsets.UTF_8)
            fun cmd(line: String, tag: String): List<String> {
                writer.write("$line\r\n"); writer.flush()
                val out = mutableListOf<String>()
                var s = reader.readLine() ?: return out
                while (!s.startsWith("$tag ")) { out.add(s); s = reader.readLine() ?: break }
                if (!s.contains(" OK ")) throw IllegalStateException("IMAP 命令失败: $line")
                return out
            }
            cmd("A1 LOGIN ${acct.user} {$pass}", "A1")
            cmd("A2 SELECT INBOX", "A2")
            val lines = cmd("A3 FETCH 1:${limit.coerceAtMost(30)} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])", "A3")
            val out = mutableListOf<MailMessage>()
            var from = ""; var subject = ""; var date = ""
            for (l in lines) {
                val t = l.trim()
                when {
                    t.startsWith("FROM:", true) -> from = t.substringAfter(":", "")
                    t.startsWith("SUBJECT:", true) -> subject = t.substringAfter(":", "")
                    t.startsWith("DATE:", true) -> date = t.substringAfter(":", "")
                    t.startsWith(")") || t.startsWith("A3 ") -> {
                        if (from.isNotBlank() || subject.isNotBlank()) out.add(MailMessage(from, subject, date))
                        from = ""; subject = ""; date = ""
                    }
                }
            }
            cmd("A4 LOGOUT", "A4")
            return out
        }
    }

    private fun fetchPop3(acct: MailAccount, pass: String, limit: Int): List<MailMessage> {
        openSocket(acct.host, acct.port, acct.ssl).use { sock ->
            val reader = BufferedReader(InputStreamReader(sock.getInputStream(), Charsets.UTF_8))
            val writer = OutputStreamWriter(sock.getOutputStream(), Charsets.UTF_8)
            fun cmd(line: String): String {
                writer.write("$line\r\n"); writer.flush()
                return reader.readLine() ?: throw IllegalStateException("POP3 连接中断")
            }
            reader.readLine() // greeting
            if (!cmd("USER ${acct.user}").startsWith("+OK")) throw IllegalStateException("POP3 用户名被拒绝")
            if (!cmd("PASS $pass").startsWith("+OK")) throw IllegalStateException("POP3 密码被拒绝")
            val stat = cmd("STAT").split(" ")
            val count = stat.getOrNull(1)?.toIntOrNull() ?: 0
            val out = mutableListOf<MailMessage>()
            for (i in 1..count.coerceAtMost(limit.coerceAtMost(30))) {
                writer.write("TOP $i 0\r\n"); writer.flush()
                if (!reader.readLine().orEmpty().startsWith("+OK")) continue
                var from = ""; var subject = ""; var date = ""
                var l = reader.readLine()
                while (l != null && l != ".") {
                    when {
                        l.startsWith("From:", true) -> from = l.substringAfter(":")
                        l.startsWith("Subject:", true) -> subject = l.substringAfter(":")
                        l.startsWith("Date:", true) -> date = l.substringAfter(":")
                    }
                    l = reader.readLine()
                }
                out.add(MailMessage(from.trim(), subject.trim(), date.trim()))
            }
            cmd("QUIT")
            return out
        }
    }

    private fun fetchExchange(acct: MailAccount, pass: String, limit: Int): List<MailMessage> {
        val soap = """<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types" xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">
  <soap:Body>
    <m:FindItem Traversal="Shallow">
      <m:ItemShape><t:BaseShape>IdOnly</t:BaseShape><t:AdditionalProperties><t:FieldURI FieldURI="item:Subject"/><t:FieldURI FieldURI="message:From"/><t:FieldURI FieldURI="item:DateTimeReceived"/></t:AdditionalProperties></m:ItemShape>
      <m:ParentFolderIds><t:DistinguishedFolderId Id="inbox"/></m:ParentFolderIds>
    </m:FindItem>
  </soap:Body>
</soap:Envelope>""".trimIndent()
        val url = if (acct.host.startsWith("http")) acct.host else "https://${acct.host}/EWS/Exchange.asmx"
        val req = Request.Builder().url(url)
            .header("Authorization", Credentials.basic(acct.user, pass))
            .post(soap.toRequestBody("text/xml; charset=utf-8".toMediaType())).build()
        http.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IllegalStateException("Exchange EWS HTTP ${resp.code}")
            val out = mutableListOf<MailMessage>()
            val subjectRe = Regex("<t:Subject>([^<]*)</t:Subject>")
            val addrRe = Regex("<t:Address>([^<]*)</t:Address>")
            val dateRe = Regex("<t:DateTimeReceived>([^<]*)</t:DateTimeReceived>")
            val subjects = subjectRe.findAll(body).toList()
            for (i in subjects.indices.take(limit.coerceAtMost(30))) {
                out.add(MailMessage(
                    from = addrRe.findAll(body).elementAtOrNull(i)?.groupValues?.getOrNull(1).orEmpty(),
                    subject = subjects[i].groupValues.getOrNull(1).orEmpty(),
                    date = dateRe.findAll(body).elementAtOrNull(i)?.groupValues?.getOrNull(1).orEmpty()
                ))
            }
            return out
        }
    }
}
