# LocalDrop LAN protocol (development draft)

This document separates the implemented development pairing API from the proposed WebRTC data-plane protocol.

## Current implementation: development only

- Android hosts HTTP on port `8765`.
- `GET /api/v1/session` returns the session ID and expiry.
- `POST /api/v1/session/{sessionId}/pair` submits a browser peer ID, display name, and six-digit pairing code.
- The Android UI is the only implemented peer-approval surface. There is no remote approval endpoint.
- SDP/ICE signaling routes and file-byte endpoints are not implemented.
- CORS is currently permissive for local browser development.

**Do not use this endpoint on an untrusted network, for confidential transfers, or expose port 8765 to the public internet.** The six-digit code is a development pairing convenience, not a cryptographic transport credential. HTTP permits a LAN observer or active attacker to read or alter pairing traffic.

## Session and pairing API

The Android host creates a random session ID and six-digit display code. Sessions expire after 10 minutes. Pairing attempts are currently limited to eight per remote address for the lifetime of the session; this is only a basic development guard.

### Read current session

`GET /api/v1/session`

### Request pairing

`POST /api/v1/session/{sessionId}/pair`

Request:

```json
{
  "peerId": "random-browser-session-id",
  "pairingCode": "123456",
  "deviceName": "Browser device"
}
```

Response while awaiting host approval:

```json
{ "status": "pending", "peerId": "random-browser-session-id" }
```

A repeated request from the same browser peer ID returns `approved` after the host approves it.

## Proposed WebRTC signaling protocol (not implemented)

The next prototype uses WebRTC DataChannels for file bytes. Local HTTP signaling exchanges only the information needed to establish the direct peer connection:

- Session ID and a random 128-bit session nonce.
- Initiator and responder peer IDs with fixed roles.
- SDP offer and answer.
- ICE candidates.

Signaling is untrusted. It must not carry file bytes or reusable transfer capabilities. Do not configure public STUN/TURN services or cloud relays in the LAN-only prototype.

### Identity comparison

Both endpoints extract the unique SHA-256 DTLS fingerprint from the offer and answer SDP and derive the same eight-digit safety number from this canonical transcript:

```text
LocalDrop WebRTC DTLS identity v1
session nonce
initiator peer ID
offer SHA-256 fingerprint
responder peer ID
answer SHA-256 fingerprint
```

The browser helpers in `web/src/lib/webrtcIdentity.ts` and `web/src/lib/webrtcPeer.ts` implement transcript derivation and a LAN-only offer/answer prototype. The returned data-channel wrapper blocks application sends and message delivery until the user confirms the peer's displayed safety number. Android transcript derivation is implemented in `android/app/src/main/java/app/localdrop/WebRtcIdentity.kt`; the app does not yet create native peer connections or expose signaling routes. The Android build pins `io.github.webrtc-sdk:android-prefixed:150.7871.10` to avoid `org.webrtc` package collisions. Dependency compatibility, native API integration, and browser/Android transcript parity still require build and device tests. If either SDP contains zero or multiple distinct SHA-256 fingerprints, fail closed.

Both devices display the number. Users must compare all digits. A mismatch, rejection, or timeout closes the peer connection. Only after both sides confirm may application data flow. This manual comparison authenticates the negotiated DTLS identities against a signaling intermediary; it is not a password or bearer token.

### After identity verification

- Host explicitly approves the peer.
- Sender proposes transfer metadata (safe display name, declared size, media type, digest).
- Receiver explicitly approves every incoming transfer.
- File bytes flow only over the established DTLS-protected DataChannel.
- Stream bounded chunks with backpressure, enforce receiver-side quotas, and compute SHA-256 while receiving.
- Publish the destination only after digest verification; remove partial data on cancellation, error, disconnect, or expiry.

## Security requirements before file transfer

- [ ] Maintained Android WebRTC implementation selected and reviewed.
- [ ] Browser and Android connect using LAN ICE candidates without public STUN/TURN.
- [ ] Both implementations derive identical safety numbers from the same transcript.
- [ ] Tampered SDP / MITM test produces different safety numbers and blocks the channel.
- [ ] Origin validation and CSRF protections on local signaling.
- [ ] Peer capability tokens are random, peer-scoped, session-scoped, and revocable.
- [ ] Every transfer requires receiver approval and server-side limits.
- [ ] DataChannel backpressure, bounded chunks, cancellation, quotas, and cleanup are tested.
- [ ] SHA-256 mismatch prevents completion.
- [ ] Physical Android + Chrome/Chromium + Firefox interoperability tests pass.

No file-byte routes should be added to the current Ktor HTTP server. The browser intentionally keeps file sending disabled.
