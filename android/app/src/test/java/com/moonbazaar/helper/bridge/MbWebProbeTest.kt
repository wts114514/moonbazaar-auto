package com.moonbazaar.helper.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MbWebProbeTest {

    @Test
    fun blankPage_noTextAndTinyHtml_isBlank() {
        assertTrue(MbWebProbe.isBlank(0, 40, 220))
        assertTrue(MbWebProbe.isBlank(0, 0, 0))
    }

    @Test
    fun pageWithVisibleText_isNotBlank() {
        assertFalse(MbWebProbe.isBlank(12, 80, 400))
        assertFalse(MbWebProbe.isBlank(1, 0, 0))
    }

    @Test
    fun pageWithRichDomButNoText_isNotBlank() {
        // 纯图片 / Canvas 页面：没有 innerText 但 DOM 足够大，不应误判为白屏
        assertFalse(MbWebProbe.isBlank(0, 4000, 9000))
        assertFalse(MbWebProbe.isBlank(0, 200, 800))
    }

    @Test
    fun cssToPx_multipliesByDensity() {
        assertEquals(0, MbWebProbe.cssToPx(0, 2.75f))
        assertEquals(1100, MbWebProbe.cssToPx(400, 2.75f))
        assertEquals(143, MbWebProbe.cssToPx(52, 2.75f))
        assertEquals(393, MbWebProbe.cssToPx(393, 1f))
    }

    @Test
    fun cssToPx_invalidDensityFallsBackToOne() {
        assertEquals(52, MbWebProbe.cssToPx(52, 0f))
        assertEquals(52, MbWebProbe.cssToPx(52, -3f))
        assertEquals(52, MbWebProbe.cssToPx(52, Float.NaN))
    }
}
