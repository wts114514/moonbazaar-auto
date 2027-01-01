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

    private val desktopUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36"
    private val mobileUa = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
    private val suffix = " MoonBazaarHelper/Android android-v1.0.7"

    @Test
    fun userAgent_defaultsToAndroidMobile_ignoringDesktopUaFromRenderer() {
        val ua = MbWebProbe.userAgent(mobileUa, desktopUa, false, suffix)
        assertTrue(ua.startsWith(mobileUa))
        assertFalse(ua.contains("Windows NT"))
        assertTrue(ua.endsWith(suffix))
    }

    @Test
    fun userAgent_desktopMode_usesPassedDesktopUa() {
        val ua = MbWebProbe.userAgent(mobileUa, desktopUa, true, suffix)
        assertEquals(desktopUa + suffix, ua)
    }

    @Test
    fun userAgent_blankMobileDefault_fallsBackToMobileNotDesktop() {
        val ua = MbWebProbe.userAgent("", desktopUa, false, suffix)
        assertTrue(ua.startsWith(MbWebProbe.MOBILE_FALLBACK_UA))
        assertFalse(ua.contains("Windows NT"))
    }

    @Test
    fun userAgent_desktopModeWithoutDesktopUa_keepsMobile() {
        val ua = MbWebProbe.userAgent(mobileUa, "", true, suffix)
        assertTrue(ua.startsWith(mobileUa))
    }
}
