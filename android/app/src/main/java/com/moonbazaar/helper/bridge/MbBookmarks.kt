package com.moonbazaar.helper.bridge

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** 书签存储：应用私有 SharedPreferences 中的 JSON 数组（与桌面 bookmarks-* 通道语义一致）。 */
object MbBookmarks {
    private const val PREFS = "mb_bookmarks"
    private const val KEY = "items"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun list(ctx: Context): JSONArray {
        val raw = prefs(ctx).getString(KEY, "[]") ?: "[]"
        return runCatching { JSONArray(raw) }.getOrDefault(JSONArray())
    }

    fun add(ctx: Context, title: String, url: String): JSONObject {
        val list = list(ctx)
        for (i in 0 until list.length()) {
            val item = list.optJSONObject(i) ?: continue
            if (item.optString("url") == url) return item
        }
        val rec = JSONObject()
            .put("id", System.currentTimeMillis().toString() + "-" + (1000 + (Math.random() * 9000).toInt()))
            .put("title", title.ifBlank { url })
            .put("url", url)
            .put("createdAt", System.currentTimeMillis())
        list.put(rec)
        prefs(ctx).edit().putString(KEY, list.toString()).apply()
        return rec
    }

    fun remove(ctx: Context, id: String): JSONArray {
        val list = list(ctx)
        val out = JSONArray()
        for (i in 0 until list.length()) {
            val item = list.optJSONObject(i) ?: continue
            if (item.optString("id") != id) out.put(item)
        }
        prefs(ctx).edit().putString(KEY, out.toString()).apply()
        return out
    }
}
