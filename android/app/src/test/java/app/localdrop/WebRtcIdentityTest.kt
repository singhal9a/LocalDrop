package app.localdrop

import kotlin.test.Test
import kotlin.test.assertEquals

class WebRtcIdentityTest {
    @Test
    fun matchesBrowserTranscriptTestVector() {
        val fingerprintA = "AA:".repeat(31) + "AA"
        val fingerprintB = "BB:".repeat(31) + "BB"
        fun sdp(fingerprint: String) = listOf(
            "v=0",
            "o=- 1 1 IN IP4 127.0.0.1",
            "s=-",
            "t=0 0",
            "a=fingerprint:sha-256 $fingerprint",
            "m=application 9 UDP/DTLS/SCTP webrtc-datachannel"
        ).joinToString("\r\n")
        assertEquals(
            "3394 2819",
            WebRtcIdentity.deriveSafetyNumber(
                "0123456789abcdef0123456789abcdef",
                "0123456789abcdef0123456789abcdef",
                "fedcba9876543210fedcba9876543210",
                sdp(fingerprintA),
                sdp(fingerprintB)
            )
        )
    }
}
