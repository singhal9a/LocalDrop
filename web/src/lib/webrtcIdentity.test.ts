import { describe, expect, it } from "vitest";
import { createSessionNonce, deriveWebRtcSafetyNumber } from "./webrtcIdentity";

const fingerprintA = "AA:".repeat(31) + "AA";
const fingerprintB = "BB:".repeat(31) + "BB";

function sdp(fingerprint: string): string {
  return [
    "v=0",
    "o=- 1 1 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=fingerprint:sha-256 " + fingerprint,
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  ].join("\r\n");
}

const transcript = {
  sessionNonce: "0123456789abcdef0123456789abcdef",
  initiatorPeerId: "0123456789abcdef0123456789abcdef",
  responderPeerId: "fedcba9876543210fedcba9876543210",
  offerSdp: sdp(fingerprintA),
  answerSdp: sdp(fingerprintB),
};

describe("WebRTC DTLS safety number", () => {
  it("is deterministic for the same role-bound transcript", async () => {
    const first = await deriveWebRtcSafetyNumber(transcript);
    const second = await deriveWebRtcSafetyNumber(transcript);
    expect(first).toBe(second);
    expect(first).toMatch(/^\d{4} \d{4}$/);\n    expect(first).toBe("3394 2819");
  });

  it("changes when either DTLS fingerprint changes", async () => {
    const baseline = await deriveWebRtcSafetyNumber(transcript);
    const changed = await deriveWebRtcSafetyNumber({
      ...transcript,
      answerSdp: sdp(fingerprintA),
    });
    expect(changed).not.toBe(baseline);
  });

  it("fails closed if an SDP contains multiple distinct fingerprints", async () => {
    await expect(
      deriveWebRtcSafetyNumber({
        ...transcript,
        offerSdp: sdp(fingerprintA) + "\r\na=fingerprint:sha-256 " + fingerprintB,
      }),
    ).rejects.toThrow("Expected one unique SHA-256 DTLS fingerprint");
  });

  it("rejects weak nonces and unsafe peer IDs", async () => {
    await expect(
      deriveWebRtcSafetyNumber({ ...transcript, sessionNonce: "1234" }),
    ).rejects.toThrow("Session nonce");
    await expect(
      deriveWebRtcSafetyNumber({ ...transcript, initiatorPeerId: "bad\npeer" }),
    ).rejects.toThrow("peer IDs");
  });

  it("creates a 128-bit random session nonce", () => {
    expect(createSessionNonce()).toMatch(/^[0-9a-f]{32}$/);
  });
});
