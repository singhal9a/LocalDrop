import { sha256 } from "@noble/hashes/sha256";

import { sha256 } from "@noble/hashes/sha256";

/**
 * Derives the human-verifiable safety number for a WebRTC offer/answer pair.
 *
 * Both endpoints must pass the exact same offer and answer SDP, session nonce,
 * and role-bound peer IDs. A mismatch means the endpoints did not negotiate
 * the same DTLS identities: stop; do not open the DataChannel for file data.
 *
 * This is a transcript-binding helper, not a substitute for WebRTC's DTLS
 * certificate verification or explicit user comparison on both devices.
 */

export type WebRtcIdentityTranscript = {
  sessionNonce: string;
  initiatorPeerId: string;
  responderPeerId: string;
  offerSdp: string;
  answerSdp: string;
};

const SHA256_FINGERPRINT = /^a=fingerprint:sha-256\s+([0-9a-f:]+)\s*$/gim;

function extractSingleFingerprint(sdp: string, label: string): string {
  const matches = [...sdp.matchAll(SHA256_FINGERPRINT)]
    .map((match) => match[1].replaceAll(":", "").toUpperCase());
  const unique = [...new Set(matches)];

  if (unique.length !== 1 || !/^[0-9A-F]{64}$/.test(unique[0])) {
    throw new Error(`Expected one unique SHA-256 DTLS fingerprint in ${label} SDP.`);
  }

  return unique[0];
}

export async function deriveWebRtcSafetyNumber(
  transcript: WebRtcIdentityTranscript,
): Promise<string> {
  const { sessionNonce, initiatorPeerId, responderPeerId, offerSdp, answerSdp } = transcript;

  if (!/^[0-9a-f]{32,}$/i.test(sessionNonce) || sessionNonce.length % 2 !== 0) {
    throw new Error("Session nonce must be at least 128 bits of hex randomness.");
  }
  const peerIdPattern = /^[a-zA-Z0-9_-]{8,128}$/;
  if (
    !peerIdPattern.test(initiatorPeerId) ||
    !peerIdPattern.test(responderPeerId) ||
    initiatorPeerId === responderPeerId
  ) {
    throw new Error("Distinct peer IDs must be 8–128 URL-safe characters.");
  }

  const offerFingerprint = extractSingleFingerprint(offerSdp, "offer");
  const answerFingerprint = extractSingleFingerprint(answerSdp, "answer");

  // Role labels make the encoding unambiguous and deterministic on both peers.
  const canonicalTranscript = [
    "LocalDrop WebRTC DTLS identity v1",
    sessionNonce.toLowerCase(),
    initiatorPeerId,
    offerFingerprint,
    responderPeerId,
    answerFingerprint,
  ].join("\n");

  // SubtleCrypto is unavailable on non-secure LAN HTTP origins.
  const digest = sha256(new TextEncoder().encode(canonicalTranscript));
  const value = new DataView(digest.buffer, digest.byteOffset, digest.byteLength)
    .getBigUint64(0, false) % 100_000_000n;

  return value.toString().padStart(8, "0").replace(/(\d{4})(\d{4})/, "$1 $2");
}

export function createSessionNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
