package app.localdrop

import java.math.BigInteger
import java.security.MessageDigest
import java.util.Locale

/** Android implementation of the browser WebRTC DTLS safety-number transcript. */
object WebRtcIdentity {
    private const val TRANSCRIPT_VERSION = "LocalDrop WebRTC DTLS identity v1"
    private val fingerprintPattern = Regex("(?im)^a=fingerprint:sha-256\\s+([0-9a-f:]+)\\s*$")
    private val peerIdPattern = Regex("^[a-zA-Z0-9_-]{8,128}$")

    fun deriveSafetyNumber(sessionNonce: String, initiatorPeerId: String, responderPeerId: String, offerSdp: String, answerSdp: String): String {
        require(sessionNonce.matches(Regex("^[0-9a-fA-F]{32,}$")) && sessionNonce.length % 2 == 0) { "Session nonce must be at least 128 bits of hex randomness." }
        require(peerIdPattern.matches(initiatorPeerId) && peerIdPattern.matches(responderPeerId) && initiatorPeerId != responderPeerId) { "Distinct peer IDs must be 8–128 URL-safe characters." }
        val offerFingerprint = extractSingleFingerprint(offerSdp, "offer")
        val answerFingerprint = extractSingleFingerprint(answerSdp, "answer")
        val transcript = listOf(TRANSCRIPT_VERSION, sessionNonce.lowercase(Locale.ROOT), initiatorPeerId, offerFingerprint, responderPeerId, answerFingerprint).joinToString("\n")
        val digest = MessageDigest.getInstance("SHA-256").digest(transcript.toByteArray(Charsets.UTF_8))
        val number = BigInteger(1, digest.copyOfRange(0, 8)).mod(BigInteger.valueOf(100_000_000L)).toInt()
        val digits = String.format(Locale.ROOT, "%08d", number)
        return digits.substring(0, 4) + " " + digits.substring(4, 8)
    }

    private fun extractSingleFingerprint(sdp: String, label: String): String {
        val unique = fingerprintPattern.findAll(sdp).map { it.groupValues[1].replace(":", "").uppercase(Locale.ROOT) }.toSet()
        require(unique.size == 1 && unique.first().matches(Regex("^[0-9A-F]{64}$"))) { "Expected one unique SHA-256 DTLS fingerprint in $label SDP." }
        return unique.first()
    }
}
