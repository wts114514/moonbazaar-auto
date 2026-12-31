package com.moonbazaar.helper.bridge

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64

/**
 * ECDSA P-256 验签单测：DER / P1363、URL-safe 无填充 base64、SPKI / raw 公钥、负例。
 */
class MbEcdsaVerifierTest {

    private val keyPair: KeyPair = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"))
    }.generateKeyPair()

    private val publicSpkiB64: String = Base64.getEncoder().encodeToString(keyPair.public.encoded)
    private val rawPublicB64: String = Base64.getEncoder().encodeToString(keyPair.public.encoded.takeLast(65).toByteArray())

    private fun signDer(data: ByteArray): ByteArray =
        Signature.getInstance("SHA256withECDSA").run {
            initSign(keyPair.private)
            update(data)
            sign()
        }

    private fun derToP1363(der: ByteArray): ByteArray {
        fun readLen(pos: Int): Pair<Int, Int> {
            val first = der[pos].toInt() and 0xff
            return if (first < 0x80) Pair(first, pos + 1)
            else {
                val n = first and 0x7f
                var v = 0
                for (i in 0 until n) v = (v shl 8) or (der[pos + 1 + i].toInt() and 0xff)
                Pair(v, pos + 1 + n)
            }
        }
        var pos = 1
        val (seqLen, p1) = readLen(pos); pos = p1
        assertEquals(0x30, der[0].toInt())
        assertEquals(der.size, pos + seqLen)
        assertEquals(0x02, der[pos].toInt()); pos++
        val (rLen, p2) = readLen(pos); pos = p2
        val r = der.copyOfRange(pos, pos + rLen).dropWhile { it == 0.toByte() }.toByteArray(); pos += rLen
        assertEquals(0x02, der[pos].toInt()); pos++
        val (sLen, p3) = readLen(pos); pos = p3
        val s = der.copyOfRange(pos, pos + sLen).dropWhile { it == 0.toByte() }.toByteArray()
        val out = ByteArray(64)
        System.arraycopy(r, 0, out, 32 - r.size, r.size)
        System.arraycopy(s, 0, out, 64 - s.size, s.size)
        return out
    }

    @Test
    fun derSignature_standardBase64_verifies() {
        val data = "扩展清单原文 manifest v1".toByteArray(Charsets.UTF_8)
        val sig = Base64.getEncoder().encodeToString(signDer(data))
        assertTrue(MbEcdsaVerifier.verifyP256Sha256(publicSpkiB64, data, sig))
    }

    @Test
    fun p1363Signature_standardBase64_verifies() {
        val data = "webcrypto p1363 signature payload".toByteArray(Charsets.UTF_8)
        val p1363 = derToP1363(signDer(data))
        assertEquals(64, p1363.size)
        val sig = Base64.getEncoder().encodeToString(p1363)
        assertTrue(MbEcdsaVerifier.verifyP256Sha256(publicSpkiB64, data, sig))
    }

    @Test
    fun urlSafeUnpaddedBase64_isDecoded() {
        val data = ByteArray(455) { (it * 31 + 7).toByte() }
        val urlSafeNoPad = Base64.getUrlEncoder().withoutPadding().encodeToString(data)
        val mixed = Base64.getUrlEncoder().withoutPadding().encodeToString(byteArrayOf(0xfb.toByte(), 0xff.toByte(), 0xfe.toByte(), 0x01))
        assertArrayEquals(data, MbEcdsaVerifier.decodeBase64Flexible(urlSafeNoPad))
        assertArrayEquals(byteArrayOf(0xfb.toByte(), 0xff.toByte(), 0xfe.toByte(), 0x01), MbEcdsaVerifier.decodeBase64Flexible(mixed))
    }

    @Test
    fun raw65BytePublicKey_verifies() {
        val data = "raw public key".toByteArray(Charsets.UTF_8)
        val sig = Base64.getEncoder().encodeToString(signDer(data))
        val raw = MbEcdsaVerifier.decodeBase64Flexible(rawPublicB64)!!
        assertEquals(65, raw.size)
        assertEquals(0x04, raw[0].toInt())
        assertTrue(MbEcdsaVerifier.verifyP256Sha256(rawPublicB64, data, sig))
    }

    @Test
    fun docExamplePublicKey_parsesAsSpki() {
        val key = MbEcdsaVerifier.publicKeyFromBase64(
            "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEeUD5F2SsjZbEAeMOqOVQ40dpHAM+borrxVZ/OADm3ly93dvG7S72wUAC3YrxVmwDZixLZaV9pQa71UGVluuyPw=="
        )
        assertNotNull(key)
    }

    @Test
    fun tamperedData_fails() {
        val data = "signed payload".toByteArray(Charsets.UTF_8)
        val sig = Base64.getEncoder().encodeToString(signDer(data))
        val tampered = "signed payloae".toByteArray(Charsets.UTF_8)
        assertFalse(MbEcdsaVerifier.verifyP256Sha256(publicSpkiB64, tampered, sig))
    }

    @Test
    fun wrongPublicKey_fails_withDetailReason() {
        val other = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val otherPub = Base64.getEncoder().encodeToString(other.public.encoded)
        val data = "signed payload".toByteArray(Charsets.UTF_8)
        val sig = Base64.getEncoder().encodeToString(signDer(data))
        val r = MbEcdsaVerifier.verifyDetail(otherPub, data, sig)
        assertFalse(r.ok)
        assertEquals("SIGNATURE_MISMATCH", r.reason)
    }

    @Test
    fun malformedSignature_returnsReason() {
        val data = "x".toByteArray()
        val r = MbEcdsaVerifier.verifyDetail(publicSpkiB64, data, "!!!not-base64!!!")
        assertFalse(r.ok)
        assertEquals("SIGNATURE_MALFORMED", r.reason)
    }
}
