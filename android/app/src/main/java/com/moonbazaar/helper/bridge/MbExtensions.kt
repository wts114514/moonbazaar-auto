package com.moonbazaar.helper.bridge

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * Manifest V3 扩展安全策略（纯 JVM 逻辑，供单元测试）。
 * 安全边界：拒绝高危权限与敏感站点匹配；扩展只作为网页内容脚本注入，
 * 无法访问 ADMIN_TOKEN / Brevo Key / 卡密与签名核心 / IMAP 凭据 / 后台页面。
 */
object ExtensionPolicy {
    private val FORBIDDEN_PERMISSIONS = setOf(
        "nativemessaging", "debugger", "privacy", "webrequestblocking", "desktopcapture"
    )
    private val SENSITIVE_HOSTS = listOf(
        Regex("api\\.moonbazaar\\.de5\\.net", RegexOption.IGNORE_CASE),
        Regex("admin-moon\\.moonbazaar\\.de5\\.net", RegexOption.IGNORE_CASE),
        Regex("moonbazaar\\.de5\\.net/admin", RegexOption.IGNORE_CASE),
        Regex("pan\\.moonbazaar\\.de5\\.net/api/admin", RegexOption.IGNORE_CASE),
        Regex("chrome-extension://", RegexOption.IGNORE_CASE),
        Regex("file://", RegexOption.IGNORE_CASE)
    )
    private val ALLOWED_ID = Regex("^[a-z0-9][a-z0-9_-]{2,63}$")
    private const val MAX_ENTRY_BYTES = 4 * 1024 * 1024
    private const val MAX_ENTRIES = 2000

    data class Validation(val permissions: List<String>, val matches: List<String>)

    @Throws(IllegalArgumentException::class)
    fun validate(manifest: JSONObject): Validation {
        if (manifest.optInt("manifest_version", 0) != 3) throw IllegalArgumentException("仅支持 Manifest V3 扩展")
        val name = manifest.optString("name", "")
        if (name.isBlank()) throw IllegalArgumentException("manifest 缺少 name")
        val version = manifest.optString("version", "")
        if (version.isBlank()) throw IllegalArgumentException("manifest 缺少 version")
        val perms = ArrayList<String>()
        manifest.optJSONArray("permissions")?.let { arr ->
            for (i in 0 until arr.length()) {
                val p = arr.optString(i, "").trim()
                if (p.isNotEmpty()) perms.add(p)
            }
        }
        val bad = perms.filter { FORBIDDEN_PERMISSIONS.contains(it.lowercase()) }
        if (bad.isNotEmpty()) throw IllegalArgumentException("包含被禁止的高危权限：" + bad.joinToString(", "))
        val matches = ArrayList<String>()
        manifest.optJSONArray("content_scripts")?.let { cs ->
            for (i in 0 until cs.length()) {
                val c = cs.optJSONObject(i) ?: continue
                val ms = c.optJSONArray("matches") ?: continue
                for (j in 0 until ms.length()) {
                    val pat = ms.optString(j, "").trim()
                    if (pat.isEmpty()) continue
                    if (pat == "<all_urls>" || SENSITIVE_HOSTS.any { it.containsMatchIn(pat) }) {
                        throw IllegalArgumentException("内容脚本匹配范围包含受限站点或 <all_urls>：" + pat)
                    }
                    matches.add(pat)
                }
            }
        }
        return Validation(perms, matches)
    }

    fun extensionId(rawName: String, fallbackSeed: String): String {
        var id = rawName.lowercase().replace(Regex("[^a-z0-9_-]+"), "-").trim('-').take(64)
        if (!ALLOWED_ID.matches(id)) {
            val seed = fallbackSeed.ifBlank { rawName }
            id = "ext-" + sha256Hex(seed.toByteArray(Charsets.UTF_8)).take(10)
        }
        return id
    }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val sb = StringBuilder(digest.size * 2)
        for (b in digest) sb.append(String.format("%02x", b))
        return sb.toString()
    }

    /** 规范化 ZIP 条目路径并拒绝路径穿越（.. / 绝对路径 / 空段）；非法返回 null。 */
    fun safeEntryPath(name: String): String? {
        if (name.isBlank()) return null
        val norm = name.replace('\\', '/').trimStart('/')
        if (norm.isEmpty() || norm.endsWith("/")) return null
        val parts = norm.split('/')
        if (parts.any { it.isEmpty() || it == "." || it == ".." }) return null
        return norm
    }

    /** Chrome 扩展匹配模式（仅 http/https；<all_urls> 一律拒绝）。 */
    fun matchPattern(pattern: String, url: String): Boolean {
        if (pattern.isBlank() || url.isBlank() || pattern == "<all_urls>") return false
        val re = Regex("^(https?)://([^/]+)(/.*)?$", RegexOption.IGNORE_CASE)
        val m = re.find(pattern.trim()) ?: return false
        val u = re.find(url.trim()) ?: return false
        val proto = m.groupValues[1].lowercase()
        if (u.groupValues[1].lowercase() != proto) return false
        val hostPat = m.groupValues[2].lowercase().substringBefore(":")
        val host = u.groupValues[2].lowercase().substringBefore(":")
        val hostOk = if (hostPat.startsWith("*.")) {
            val base = hostPat.substring(2)
            base.isNotEmpty() && (host == base || host.endsWith("." + base))
        } else hostPat == host
        if (!hostOk) return false
        val pathPat = m.groupValues[3].ifEmpty { "/" }
        val path = u.groupValues[3].ifEmpty { "/" }
        if (pathPat == "/*" || pathPat == "*" || pathPat == "/") return true
        if (pathPat.endsWith("/*")) return path.startsWith(pathPat.dropLast(1))
        if (pathPat.endsWith("*")) return path.startsWith(pathPat.dropLast(1))
        return path == pathPat || path.startsWith(pathPat.trimEnd('/') + "/")
    }

    /** 解压 ZIP 到 内存映射（仅普通文件，拒绝目录穿越；超过上限的条目丢弃）。 */
    @Throws(IllegalArgumentException::class)
    fun unzip(buffer: ByteArray): LinkedHashMap<String, ByteArray> {
        if (buffer.isEmpty()) throw IllegalArgumentException("扩展包为空")
        val out = LinkedHashMap<String, ByteArray>()
        var count = 0
        ZipInputStream(ByteArrayInputStream(buffer)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                count++
                if (count > MAX_ENTRIES) throw IllegalArgumentException("扩展包文件数量过多")
                if (!entry.isDirectory) {
                    val safe = safeEntryPath(entry.name)
                    if (safe != null) {
                        val bytes = readLimited(zis, MAX_ENTRY_BYTES)
                        if (bytes != null) out[safe] = bytes
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }
        if (out.isEmpty()) throw IllegalArgumentException("ZIP 内容为空或已损坏")
        return out
    }

    private fun readLimited(input: ZipInputStream, limit: Int): ByteArray? {
        val bos = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
            val n = input.read(buf)
            if (n <= 0) break
            total += n
            if (total > limit) return null
            bos.write(buf, 0, n)
        }
        return bos.toByteArray()
    }
}

/** 本地扩展管理（Android 等价实现）：ZIP / 本地文件夹安装、启停、卸载、权限查询与内容脚本注入。 */
class MbExtensions(private val context: Context) {
    private val rootDir: File = File(context.filesDir, "extensions")
    private val metaFile: File = File(context.filesDir, "extensions.json")
    private val items: MutableList<JSONObject> = load()

    private fun load(): MutableList<JSONObject> {
        val out = ArrayList<JSONObject>()
        runCatching {
            if (metaFile.exists()) {
                val arr = JSONArray(metaFile.readText())
                for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { out.add(it) }
            }
        }
        return out
    }

    private fun save() {
        runCatching {
            rootDir.mkdirs()
            metaFile.writeText(JSONArray(items).toString())
        }
    }

    private fun find(id: String): JSONObject? = items.firstOrNull { it.optString("id") == id }

    private fun prefs() = context.getSharedPreferences("mb_ext_prefs", Context.MODE_PRIVATE)
    fun devMode(): Boolean = prefs().getBoolean("devMode", false)
    fun setDevMode(enabled: Boolean): Boolean {
        prefs().edit().putBoolean("devMode", enabled).apply()
        return enabled
    }

    fun list(): JSONArray {
        val arr = JSONArray()
        items.forEach { rec ->
            arr.put(JSONObject()
                .put("id", rec.optString("id"))
                .put("name", rec.optString("name"))
                .put("version", rec.optString("version"))
                .put("description", rec.optString("description"))
                .put("enabled", rec.optBoolean("enabled", true))
                .put("permissions", rec.optJSONArray("permissions") ?: JSONArray())
                .put("matches", rec.optJSONArray("matches") ?: JSONArray())
                .put("tier", rec.optString("tier", "free"))
                .put("requiresLicense", rec.optBoolean("requiresLicense", false))
                .put("sha256", rec.optString("sha256"))
                .put("source", rec.optString("source", "local"))
                .put("devMode", rec.optBoolean("devMode", false))
                .put("iconDataUrl", rec.optString("iconDataUrl")))
        }
        return arr
    }

    private fun iconDataUrl(dir: File, manifest: JSONObject): String {
        val candidates = ArrayList<String>()
        listOf("icons", "action", "browser_action").forEach { key ->
            val v = manifest.opt(key) ?: return@forEach
            when (v) {
                is String -> candidates.add(v)
                is JSONObject -> {
                    val ks = v.keys()
                    while (ks.hasNext()) candidates.add(v.optString(ks.next()))
                }
            }
        }
        for (rel in candidates) {
            val safe = ExtensionPolicy.safeEntryPath(rel) ?: continue
            val f = File(dir, safe)
            if (f.isFile && f.length() in 1..65536) {
                val bytes = runCatching { f.readBytes() }.getOrNull() ?: continue
                val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: continue
                return runCatching {
                    val scaled = Bitmap.createScaledBitmap(bmp, 48, 48, true)
                    val bos = ByteArrayOutputStream()
                    scaled.compress(Bitmap.CompressFormat.PNG, 92, bos)
                    "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP)
                }.getOrDefault("")
            }
        }
        return ""
    }

    @Synchronized
    @Throws(IllegalArgumentException::class)
    fun installFromBytes(buffer: ByteArray, opts: JSONObject): JSONObject {
        if (buffer.size > 8 * 1024 * 1024) throw IllegalArgumentException("扩展包过大（上限 8MB）")
        val files = ExtensionPolicy.unzip(buffer)
        val manifestBytes = files["manifest.json"] ?: throw IllegalArgumentException("ZIP 内缺少 manifest.json")
        val manifest = JSONObject(String(manifestBytes, Charsets.UTF_8))
        val v = ExtensionPolicy.validate(manifest)
        val actualSha = ExtensionPolicy.sha256Hex(buffer)
        val wantSha = opts.optString("sha256", "")
        if (wantSha.isNotBlank() && !wantSha.equals(actualSha, ignoreCase = true)) throw IllegalArgumentException("扩展包 SHA-256 校验失败")
        val id = ExtensionPolicy.extensionId(opts.optString("id", manifest.optString("name", "")), actualSha)
        val dir = File(rootDir, id)
        if (dir.exists()) dir.deleteRecursively()
        dir.mkdirs()
        for ((rel, data) in files) {
            val dest = File(dir, rel)
            dest.parentFile?.mkdirs()
            dest.writeBytes(data)
        }
        val rec = JSONObject()
            .put("id", id)
            .put("name", manifest.optString("name"))
            .put("version", manifest.optString("version"))
            .put("description", manifest.optString("description", ""))
            .put("permissions", JSONArray(v.permissions))
            .put("matches", JSONArray(v.matches))
            .put("enabled", true)
            .put("sha256", actualSha)
            .put("tier", opts.optString("tier", manifest.optString("tier", "free")))
            .put("requiresLicense", opts.optBoolean("requiresLicense", manifest.optBoolean("requiresLicense", false)))
            .put("source", opts.optString("source", "local-zip"))
            .put("devMode", opts.optBoolean("devMode", false))
            .put("dir", dir.absolutePath)
            .put("iconDataUrl", iconDataUrl(dir, manifest))
        items.removeAll { it.optString("id") == id }
        items.add(rec)
        save()
        return rec
    }

    @Synchronized
    @Throws(IllegalArgumentException::class)
    fun installFromFolder(folderPath: String, devMode: Boolean): JSONObject {
        val src = File(folderPath)
        if (!src.isDirectory) throw IllegalArgumentException("目录不存在：$folderPath")
        val mf = File(src, "manifest.json")
        if (!mf.isFile) throw IllegalArgumentException("目录中缺少 manifest.json")
        val manifestText = mf.readText()
        val manifest = JSONObject(manifestText)
        val v = ExtensionPolicy.validate(manifest)
        val id = ExtensionPolicy.extensionId(manifest.optString("name", src.name), manifestText)
        val dest = File(rootDir, id)
        if (dest.exists()) dest.deleteRecursively()
        dest.mkdirs()
        copyDir(src, dest, 0)
        val rec = JSONObject()
            .put("id", id)
            .put("name", manifest.optString("name"))
            .put("version", manifest.optString("version"))
            .put("description", manifest.optString("description", ""))
            .put("permissions", JSONArray(v.permissions))
            .put("matches", JSONArray(v.matches))
            .put("enabled", true)
            .put("sha256", "")
            .put("tier", "free")
            .put("requiresLicense", false)
            .put("source", "folder")
            .put("devMode", devMode)
            .put("dir", dest.absolutePath)
            .put("iconDataUrl", iconDataUrl(dest, manifest))
        items.removeAll { it.optString("id") == id }
        items.add(rec)
        save()
        return rec
    }

    @Throws(IllegalArgumentException::class)
    private fun copyDir(src: File, dst: File, depth: Int) {
        if (depth > 6) throw IllegalArgumentException("目录层级过深")
        val files = src.listFiles() ?: return
        if (files.size > 500) throw IllegalArgumentException("目录文件过多")
        for (f in files) {
            if (f.isDirectory) {
                val d = File(dst, f.name)
                d.mkdirs()
                copyDir(f, d, depth + 1)
            } else if (f.isFile && f.length() <= 4 * 1024 * 1024) {
                val safe = ExtensionPolicy.safeEntryPath(f.name) ?: continue
                f.copyTo(File(dst, safe), overwrite = true)
            }
        }
    }

    /** 仅解析并校验 ZIP 清单（安装前权限确认用），不写入磁盘。 */
    fun inspectZip(base64: String): JSONObject {
        return try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            if (bytes.size > 8 * 1024 * 1024) return JSONObject().put("ok", false).put("error", "ZIP 过大（上限 8MB）")
            val files = ExtensionPolicy.unzip(bytes)
            val manifestBytes = files["manifest.json"] ?: return JSONObject().put("ok", false).put("error", "ZIP 内缺少 manifest.json")
            val manifest = JSONObject(String(manifestBytes, Charsets.UTF_8))
            val v = ExtensionPolicy.validate(manifest)
            JSONObject().put("ok", true).put("manifest", JSONObject()
                .put("name", manifest.optString("name"))
                .put("version", manifest.optString("version"))
                .put("description", manifest.optString("description", ""))
                .put("permissions", JSONArray(v.permissions))
                .put("matches", JSONArray(v.matches)))
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "manifest 校验失败")
        }
    }

    @Synchronized
    fun setEnabled(id: String, enabled: Boolean): JSONObject? {
        val rec = find(id) ?: return null
        rec.put("enabled", enabled)
        save()
        return rec
    }

    @Synchronized
    fun uninstall(id: String): Boolean {
        val rec = find(id) ?: return false
        val dir = rec.optString("dir", "")
        if (dir.isNotBlank()) runCatching { File(dir).deleteRecursively() }
        items.removeAll { it.optString("id") == id }
        save()
        return true
    }

    fun permissions(id: String): JSONObject? {
        val rec = find(id) ?: return null
        return JSONObject()
            .put("id", rec.optString("id"))
            .put("name", rec.optString("name"))
            .put("permissions", rec.optJSONArray("permissions") ?: JSONArray())
            .put("matches", rec.optJSONArray("matches") ?: JSONArray())
            .put("tier", rec.optString("tier", "free"))
    }

    /** 返回匹配该 URL 且已启用扩展的内容脚本代码（按 manifest 声明顺序）。 */
    fun scriptsForUrl(url: String): List<String> {
        val out = ArrayList<String>()
        if (!url.startsWith("http://", true) && !url.startsWith("https://", true)) return out
        items.toList().forEach { rec ->
            if (!rec.optBoolean("enabled", true)) return@forEach
            val dir = File(rec.optString("dir", ""))
            if (!dir.isDirectory) return@forEach
            runCatching {
                val manifest = JSONObject(File(dir, "manifest.json").readText())
                val cs = manifest.optJSONArray("content_scripts") ?: return@runCatching
                for (i in 0 until cs.length()) {
                    val c = cs.optJSONObject(i) ?: continue
                    val ms = c.optJSONArray("matches") ?: continue
                    var hit = false
                    for (j in 0 until ms.length()) {
                        if (ExtensionPolicy.matchPattern(ms.optString(j, ""), url)) { hit = true; break }
                    }
                    if (!hit) continue
                    val js = c.optJSONArray("js") ?: continue
                    for (k in 0 until js.length()) {
                        val safe = ExtensionPolicy.safeEntryPath(js.optString(k, "")) ?: continue
                        val f = File(dir, safe)
                        if (f.isFile && f.length() <= 512 * 1024) out.add(f.readText())
                    }
                }
            }
        }
        return out.take(8)
    }
}
