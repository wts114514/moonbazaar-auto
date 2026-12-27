package com.moonbazaar.helper.data

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 登录回调深链校验单测。
 *
 * 目标：只接受与 AndroidManifest 中 intent-filter 完全一致的地址，
 * 避免任意 `mnb://...` 被当成合法回调注入令牌。
 */
class CallbackRulesTest {

    @Test
    fun exactCallback_isTrusted() {
        assertTrue(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH))
    }

    @Test
    fun schemeAndHost_areCaseInsensitive() {
        assertTrue(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME.uppercase(), AppConfig.CALLBACK_HOST.uppercase(), AppConfig.CALLBACK_PATH))
    }

    @Test
    fun trailingSlash_isTolerated() {
        assertTrue(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH + "/"))
    }

    // ---------------- 必须拒绝 ----------------

    @Test
    fun wrongScheme_isRejected() {
        assertFalse(isTrustedCallbackUri("https", AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME + "x", AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH))
    }

    @Test
    fun wrongHost_isRejected() {
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, "evil", AppConfig.CALLBACK_PATH))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST + ".evil.com", AppConfig.CALLBACK_PATH))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, "evil.com", AppConfig.CALLBACK_PATH))
    }

    @Test
    fun wrongPath_isRejected() {
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH + "2"))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH + "/../x"))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, "/"))
    }

    @Test
    fun missingParts_areRejected() {
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, null, AppConfig.CALLBACK_PATH))
        assertFalse(isTrustedCallbackUri(AppConfig.CALLBACK_SCHEME, AppConfig.CALLBACK_HOST, null))
        assertFalse(isTrustedCallbackUri(null, AppConfig.CALLBACK_HOST, AppConfig.CALLBACK_PATH))
    }
}
