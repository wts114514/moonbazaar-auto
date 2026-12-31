package com.moonbazaar.helper.bridge

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.webkit.URLUtil
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * 下载管理（Android 等价实现）：WebView DownloadListener → 系统 DownloadManager 入队，
 * 记录保存在应用私有 SharedPreferences，文件落在应用外部下载目录（无需存储权限）。
 */
class MbDownloads(private val context: Context) {
    private val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
    private var seq = 0

    private fun prefs() = context.getSharedPreferences("mb_downloads", Context.MODE_PRIVATE)

    private fun dir(): File {
        val d = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: File(context.filesDir, "downloads")
        if (!d.exists()) d.mkdirs()
        return d
    }

    private fun records(): JSONArray =
        runCatching { JSONArray(prefs().getString("items", "[]") ?: "[]") }.getOrDefault(JSONArray())

    private fun save(arr: JSONArray) {
        prefs().edit().putString("items", arr.toString()).apply()
    }

    fun dirPath(): String = runCatching { dir().absolutePath }.getOrDefault("")

    /** 入队一个下载并记录；notify 用于通知渲染层刷新列表。 */
    @Synchronized
    fun enqueue(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?,
        contentLength: Long,
        notify: () -> Unit
    ) {
        if (url.isBlank()) return
        val safeName = URLUtil.guessFileName(url, contentDisposition, mimeType).ifBlank { "download.bin" }
        if (safeName.contains('/') || safeName.contains('\\') || safeName.contains("..")) return
        val target = File(dir(), safeName)
        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle(safeName)
            .setDescription(url)
            .setMimeType(mimeType)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, safeName)
        if (!userAgent.isNullOrBlank()) request.addRequestHeader("User-Agent", userAgent)
        val dmId = runCatching { dm.enqueue(request) }.getOrDefault(-1L)
        if (dmId < 0) return
        val rec = JSONObject()
            .put("id", "dl-" + System.currentTimeMillis() + "-" + (++seq))
            .put("dmId", dmId)
            .put("filename", safeName)
            .put("url", url)
            .put("path", target.absolutePath)
            .put("mimeType", mimeType ?: "")
            .put("userAgent", userAgent ?: "")
            .put("contentDisposition", contentDisposition ?: "")
            .put("totalBytes", if (contentLength > 0) contentLength else 0L)
            .put("receivedBytes", 0L)
            .put("state", "in_progress")
            .put("startTime", System.currentTimeMillis())
        val arr = records()
        val out = JSONArray().put(rec)
        for (i in 0 until arr.length()) {
            if (out.length() >= 200) break
            arr.optJSONObject(i)?.let { out.put(it) }
        }
        save(out)
        notify()
    }

    /** 根据 DownloadManager 查询刷新进行中的记录状态。 */
    private fun refresh(arr: JSONArray): JSONArray {
        var changed = false
        for (i in 0 until arr.length()) {
            val rec = arr.optJSONObject(i) ?: continue
            val state = rec.optString("state")
            if (state != "in_progress" && state != "paused") continue
            val dmId = rec.optLong("dmId", -1L)
            if (dmId < 0) continue
            try {
                val q = DownloadManager.Query().setFilterById(dmId)
                dm.query(q).use { c ->
                    if (c != null && c.moveToFirst()) {
                        val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                        val got = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                        val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                        if (got >= 0) rec.put("receivedBytes", got)
                        if (total > 0) rec.put("totalBytes", total)
                        val next = when (status) {
                            DownloadManager.STATUS_SUCCESSFUL -> "completed"
                            DownloadManager.STATUS_FAILED -> "failed"
                            DownloadManager.STATUS_PAUSED -> "paused"
                            else -> "in_progress"
                        }
                        if (next != state) { rec.put("state", next); changed = true }
                    } else {
                        rec.put("state", "failed")
                        changed = true
                    }
                }
            } catch (e: Exception) {
                // 查询失败时保持原状态，不打断列表展示
            }
        }
        if (changed) save(arr)
        return arr
    }

    @Synchronized
    fun list(): JSONArray = refresh(records())

    private fun find(arr: JSONArray, id: String): JSONObject? {
        for (i in 0 until arr.length()) {
            val it = arr.optJSONObject(i) ?: continue
            if (it.optString("id") == id) return it
        }
        return null
    }

    @Synchronized
    fun open(id: String): JSONObject {
        val arr = refresh(records())
        val rec = find(arr, id) ?: return JSONObject().put("ok", false).put("error", "下载记录不存在")
        if (rec.optString("state") != "completed") return JSONObject().put("ok", false).put("error", "文件尚未下载完成")
        val dmId = rec.optLong("dmId", -1L)
        val uri = if (dmId >= 0) runCatching { dm.getUriForDownloadedFile(dmId) }.getOrNull() else null
        if (uri == null) return JSONObject().put("ok", false).put("error", "文件不存在或已完成下载")
        return try {
            val view = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, rec.optString("mimeType").ifBlank { "*/*" })
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(Intent.createChooser(view, "打开下载文件").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            JSONObject().put("ok", true)
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "无法打开文件")
        }
    }

    @Synchronized
    fun delete(id: String): JSONObject {
        val arr = records()
        val rec = find(arr, id)
        if (rec != null) {
            val dmId = rec.optLong("dmId", -1L)
            if (dmId >= 0) runCatching { dm.remove(dmId) }
            val path = rec.optString("path")
            if (path.isNotBlank()) runCatching { File(path).delete() }
            val out = JSONArray()
            for (i in 0 until arr.length()) {
                val it = arr.optJSONObject(i) ?: continue
                if (it.optString("id") != id) out.put(it)
            }
            save(out)
        }
        return JSONObject().put("ok", true)
    }

    @Synchronized
    fun resume(id: String): JSONObject {
        val arr = refresh(records())
        val rec = find(arr, id) ?: return JSONObject().put("ok", false).put("error", "该下载任务已结束，请重新下载")
        if (rec.optString("state") == "completed") return JSONObject().put("ok", false).put("error", "该下载任务已完成")
        val dmId = rec.optLong("dmId", -1L)
        if (dmId >= 0) runCatching { dm.remove(dmId) }
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val it = arr.optJSONObject(i) ?: continue
            if (it.optString("id") != id) out.put(it)
        }
        save(out)
        enqueue(rec.optString("url"), rec.optString("userAgent"), rec.optString("contentDisposition"), rec.optString("mimeType"), rec.optLong("totalBytes", 0L)) {}
        return JSONObject().put("ok", true)
    }
}
