# LocalDrop LAN protocol (development draft)

This document describes the development pairing/signalling scaffold and the first computer-to-Android file-transfer direction.

## Current implementation: development only

- Android hosts HTTP on port `8765`.
- `GET /api/v1/session` returns the session ID and expiry.
- `POST /api/v1/pair` accepts a browser peer ID, display name, and six-digit pairing code; the server returns the internal session ID to the browser automatically.
- The Android UI is the peer-approval surface. The browser polls `GET /api/v1/session/{sessionId}/peer/{peerId}/status` and detects approval automatically; users do not submit the pairing code a second time.
- After Android host approval, `POST /api/v1/session/{sessionId}/webrtc/offer` accepts a browser SDP offer, session nonce, and role-bound peer IDs. Android creates a WebRTC answer and returns the answer SDP and derived safety number.
- Browser sends remain gated until the user confirms the safety number shown by Android; Android additionally requires per-file approval.
- Before each file, the browser sends a protocol-version handshake and requires an Android `receiver-ready` acknowledgement. Android acknowledges each valid metadata offer before the browser waits for the user's approval. This distinguishes a missing DataChannel receiver from a user who has not accepted the transfer.
- The browser-to-Android transfer path sends a metadata offer, waits for Android approval, streams 48 KiB ordered chunks with browser-side DataChannel backpressure, and finishes with a control message.
- Android writes to a private temporary file and calculates SHA-256 while receiving. It publishes the file to Downloads/LocalDrop only after both declared size and digest match. Cancellation, oversize, mismatch, and file I/O errors discard the temporary data.
- The first transfer implementation supports computer-to-Android only, one active file per peer, with a 1 GiB limit. Android-to-computer and Android-to-Android transfer remain pending.
- The user's physical-device test has confirmed Android-to-Linux pairing; end-to-end file transfer still requires physical-device validation.
- CORS is currently permissive for local browser development.

**Do not use this endpoint on an untrusted network, for confidential transfers, or expose port 8765 to the public internet.** The six-digit code is a development pairing convenience, not a cryptographic transport credential. HTTP permits a LAN observer or active attacker to read or alter pairing traffic.

## Session and pairing API

The Android host creates a random session ID and six-digit display code. Sessions expire after 10 minutes. Pairing attempts are currently limited to eight per remote address for the lifetime of the session; this is only a basic development guard.

### Read current session

`GET /api/v1/session`

### Request pairing

`POST /api/v1/pair`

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

The browser receives the session ID in the response and polls the peer-status endpoint. It moves to the connected/approved UI automatically after the host approves the request.

## DataChannel file-transfer protocol (computer-to-Android implemented; reverse direction pending)

The direct WebRTC DataChannel carries file bytes after browser-side safety-number confirmation and separate Android approval of each file. Local HTTP signalling must exchange only the information needed to establish the direct peer connection:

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

The browser helpers in `web/src/lib/webrtcIdentity.ts` and `web/src/lib/webrtcPeer.ts` create a LAN-only offer and derive a safety number. The React UI posts its gathered SDP offer to `POST /api/v1/session/{sessionId}/webrtc/offer` after Android peer approval. Android creates an answer using the prefixed `io.github.webrtc-sdk:android-prefixed:150.7871.10` library, gathers LAN ICE candidates, derives a safety number in `WebRtcIdentity.kt`, and displays it beside the approved peer in the Android UI. No STUN/TURN servers are configured. The browser blocks its own application sends/message delivery until the user enters the number displayed on Android. The Android side displays but does not yet participate in a mutual second-endpoint confirmation. The physical transfer path remains a development prototype; CI checks do not establish physical-device interoperability. If either SDP contains zero or multiple distinct SHA-256 fingerprints, fail closed.

Both devices display the number. Users must compare all digits. A mismatch, rejection, or timeout closes the peer connection. Only after both sides confirm may application data flow. This manual comparison authenticates the negotiated DTLS identities against a signaling intermediary; it is not a password or bearer token.

### Transfer control messages

- `sender-hello` / `receiver-ready`: protocol version 1 handshake proving the Android DataChannel observer is attached before a file offer is sent.
- `transfer-offer`: transfer ID, display name, declared byte size, MIME type, and SHA-256 digest.
- `transfer-offer-received`: Android has parsed the offer and published it to the incoming-transfer UI; this is not acceptance.
- `transfer-accepted` / `transfer-rejected`: Android's per-file approval decision.
- Binary DataChannel messages: 48 KiB ordered chunks, with browser-side buffered-amount backpressure.
- `transfer-finish`: end-of-stream marker.
- `transfer-result` / `transfer-failed`: Android verification outcome and save location.
- `transfer-cancel`: sender cancellation.

The Android receiver accepts one active file per peer, caps it at 1 GiB, writes to private cache while hashing, and publishes to Downloads/LocalDrop only after size and SHA-256 match. Failed, cancelled, oversized, and mismatched transfers do not appear as completed downloads.

## Security requirements before file transfer

- [x] Android WebRTC implementation selected and initial LAN answerer scaffold added (runtime compatibility still unverified).
- [ ] Browser and Android connect reliably using LAN ICE candidates without public STUN/TURN on supported devices and browsers.
- [ ] Both implementations derive identical safety numbers from the same transcript.
- [ ] Tampered SDP / MITM test produces different safety numbers and blocks the channel.
- [ ] Origin validation and CSRF protections on local signaling.
- [ ] Peer capability tokens are random, peer-scoped, session-scoped, and revocable.
- [x] The first direction requires Android approval per file and enforces a 1 GiB receive limit.
- [x] The browser sends bounded 48 KiB chunks and applies buffered-amount backpressure.
- [x] Android calculates SHA-256 before publishing a received file and deletes temporary files on cancellation or validation failure.
- [ ] Device-level tests cover real transfers, tampered payloads, cancellation, disconnect cleanup, and large files.
- [ ] Physical Android + Chrome/Chromium + Firefox interoperability tests pass.

No file-byte routes should be added to the current Ktor HTTP server. The browser currently exposes the computer-to-Android send path; phone-to-computer remains disabled.
