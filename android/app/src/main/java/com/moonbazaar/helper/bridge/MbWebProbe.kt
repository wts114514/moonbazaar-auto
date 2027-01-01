package com.moonbazaar.helper.bridge

/**
 * WebView 页面健康判定与 CSS px → 物理像素换算的纯函数（可被 JVM 单元测试直接覆盖）。
 */
object MbWebProbe {
    /** 空白页判定：正文无可见文字，且 body / 整个文档的 HTML 长度都极小。 */
    const val MIN_BODY_HTML_LEN = 160
    const val MIN_DOC_HTML_LEN = 600

    fun isBlank(textLen: Int, bodyHtmlLen: Int, docHtmlLen: Int): Boolean =
        textLen <= 0 && bodyHtmlLen < MIN_BODY_HTML_LEN && docHtmlLen < MIN_DOC_HTML_LEN

    /**
     * WebView 里 getBoundingClientRect() 返回 CSS px（1 CSS px ≈ 1 dp），
     * Android 的 LayoutParams 使用物理像素，需要乘以 density（v1.0.5 误除以 density 导致覆盖区被缩小）。
     */
    fun cssToPx(cssPx: Int, density: Float): Int {
        val d = if (density.isFinite() && density > 0f) density else 1f
        return Math.round(cssPx * d)
    }
}
