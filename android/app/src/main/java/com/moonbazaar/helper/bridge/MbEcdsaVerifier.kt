package com.moonbazaar.helper.bridge

import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

/**
 * ECDSA P-256 / SHA-256 验签（扩展商店清单、UI 热更新清单共用）。
 *
 * 兼容以下编码差异，避免前后端格式不一致导致验签恒失败：
 *  - base64：标准字母表或 URL-safe（`-`/`_`）、带或不带 `=` 填充、含换行/空白；
 *  - 签名：DER(ASN.1) 或 Web Crypto 默认输出的 P1363（64 字节 r||s）；
 *  - 公钥：X.509 SPKI(base64) 或 65 字节 raw 未压缩点（0x04 || X || Y）。
 *
 * 只依赖 JDK/JCA 标准库，可在 JVM 单元测试中直接运行。
 */
object MbEcdsaVerifier {
    data class VerifyResult(val ok: Boolean, val reason: String = "")

    /** P-256 SubjectPublicKeyInfo 头部（26 字节），拼接 65 字节 raw 公钥即得 X.509 SPKI DER。 */
    private val P256_SPKI_PREFIX = byteArrayOf(
        0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2A, 0x86.toByte(), 0x48, 0xCE.toByte(), 0x3D, 0x02, 0x01,
        0x06, 0x08, 0x2A, 0x86.toByte(), 0x48, 0xCE.toByte(), 0x3D, 0x03, 0x01, 0x07,
        0x03, 0x42, 0x00
    )

    /** 宽松 base64 解码：URL-safe → 标准、补齐 `=` 填充、忽略空白；非法输入返回 null。 */
    fun decodeBase64Flexible(raw: String): ByteArray? {
        val cleaned = raw.trim().filterNot { it.isWhitespace() }.replace('-', '+').replace('_', '/')
        if (cleaned.isEmpty()) return null
        val rem = cleaned.length % 4
        if (rem == 1) return null
        val padded = if (rem == 0) cleaned else cleaned + "=".repeat(4 - rem)
        return runCatching { Base64.getDecoder().decode(padded) }.getOrNull()
    }

    /** 从 base64 公钥构造 EC PublicKey（自动识别 SPKI 与 raw 65 字节）。 */
    fun publicKeyFromBase64(encoded: String): PublicKey? {
        val bytes = decodeBase64Flexible(encoded) ?: return null
        val spki = if (bytes.size == 65 && bytes[0] == 0x04.toByte()) P256_SPKI_PREFIX + bytes else bytes
        return runCatching {
            KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(spki))
        }.getOrNull()
    }

    fun verifyP256Sha256(publicKeyB64: String, data: ByteArray, signatureB64: String): Boolean =
        verifyDetail(publicKeyB64, data, signatureB64).ok

    fun verifyDetail(publicKeyB64: String, data: ByteArray, signatureB64: String): VerifyResult {
        val pub = publicKeyFromBase64(publicKeyB64) ?: return VerifyResult(false, "PUBLIC_KEY_INVALID")
        val sig = decodeBase64Flexible(signatureB64) ?: return VerifyResult(false, "SIGNATURE_MALFORMED")
        // 1) 标准 DER 签名
        if (verifyDer(pub, data, sig)) return VerifyResult(true)
        // 2) Web Crypto 默认 P1363（64 字节 r||s）：转 DER 后重试
        if (sig.size == 64 && verifyDer(pub, data, p1363ToDer(sig))) return VerifyResult(true)
        return VerifyResult(false, "SIGNATURE_MISMATCH")
    }

    private fun verifyDer(pub: PublicKey, data: ByteArray, derSig: ByteArray): Boolean = runCatching {
        val v = Signature.getInstance("SHA256withECDSA")
        v.initVerify(pub)
        v.update(data)
        v.verify(derSig)
    }.getOrDefault(false)

    /** P1363（r||s，各 32 字节）→ ASN.1 DER SEQUENCE(INTEGER r, INTEGER s)。 */
    fun p1363ToDer(raw: ByteArray): ByteArray {
        require(raw.size == 64) { "P1363 ECDSA 签名必须为 64 字节" }
        val r = derInteger(raw.copyOfRange(0, 32))
        val s = derInteger(raw.copyOfRange(32, 64))
        val body = byteArrayOf(0x02) + derLength(r.size) + r + byteArrayOf(0x02) + derLength(s.size) + s
        return byteArrayOf(0x30) + derLength(body.size) + body
    }

    private fun derInteger(value: ByteArray): ByteArray {
        var start = 0
        while (start < value.size - 1 && value[start] == 0.toByte()) start++
        val trimmed = value.copyOfRange(start, value.size)
        return if (trimmed[0].toInt() and 0x80 != 0) byteArrayOf(0x00) + trimmed else trimmed
    }

    private fun derLength(len: Int): ByteArray = when {
        len < 0x80 -> byteArrayOf(len.toByte())
        len < 0x100 -> byteArrayOf(0x81.toByte(), len.toByte())
        else -> byteArrayOf(0x82.toByte(), (len shr 8).toByte(), len.toByte())
    }
}
