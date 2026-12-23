# LocalDrop LAN protocol (development draft)

This document describes the implemented development pairing API and the security gates required before file transfer.

## Current implementation: development only

- Android hosts HTTP on port `8765`.
- `GET /api/v1/session` returns the session ID and expiry.
- `POST /api/v1/session/{sessionId}/pair` submits a browser peer ID, display name, and six-digit pairing code.
- The Android UI is the only implemented peer-approval surface. There is no remote approval endpoint.
- WebSocket events and file-byte endpoints are not implemented.
- CORS is currently permissive for local browser development.

**Do not use this endpoint on an untrusted network, for confidential transfers, or expose port 8765 to the public internet.** The six-digit code is a development pairing convenience, not a cryptographic transport credential. HTTP permits a LAN observer or active attacker to read or alter pairing traffic.

## Session

The Android host creates a random session ID and six-digit display code. Sessions expire after 10 minutes. Pairing attempts are currently limited to eight per remote address for the lifetime of the session; this is only a basic development guard and is not robust abuse prevention.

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

## Security requirements before file transfer

The following is a design checklist, not implemented functionality. Do not add file-byte routes until each item has an implementation and tests.

1. **Authenticated transport.** Use TLS 1.3 for the Android-hosted HTTP/WebSocket API. Generate a session-scoped certificate and show its SHA-256 certificate fingerprint on Android. The browser must verify that fingerprint through a documented browser certificate-inspection/trust step before sending any pairing secret or file bytes. Never silently accept an unverified certificate. If this browser UX proves too fragile, prototype WebRTC DataChannels with an out-of-band verified DTLS fingerprint instead; do not fall back to unauthenticated HTTP.
2. **Origin and request protections.** Remove `anyHost()`. Allow only the exact development/production browser origins required by the selected deployment. Validate `Origin` on state-changing requests, reject unexpected content types, and use unpredictable per-session nonces to prevent cross-site request forgery. CORS is not authentication.
3. **Peer authorization.** After the user approves a peer on Android, issue a cryptographically random capability of at least 128 bits, scoped to that peer and session, expiring with the session. Store only a hash server-side; compare in constant time. Never use the six-digit display code as a bearer token.
4. **Transfer authorization.** Every incoming transfer has a metadata proposal (safe display name, declared size, media type, digest) and requires receiver approval. Enforce per-file, per-session, and concurrent-transfer limits on the server, not just in the UI.
5. **Bounded streaming.** Stream request/response bodies to temporary files in bounded chunks. Do not buffer whole files in memory. Enforce byte limits while streaming, sanitize names, generate storage names independently, and never interpret a received filename as a path.
6. **Integrity and lifecycle.** Compute SHA-256 while receiving and compare it with the sender's declared digest before marking a transfer complete. A digest detects corruption; TLS authenticates the connection. Clean partial files on cancellation, expiry, errors, and app shutdown. Add explicit cancellation and timeout handling.
7. **Observability and privacy.** Keep file names, content, and hashes out of logs by default. Do not add cloud relay, analytics, or remote file storage.

## Not implemented

- TLS and certificate fingerprint verification.
- Origin restrictions and CSRF protections.
- Approved-peer capability tokens.
- Transfer metadata negotiation and receiver-side transfer approval.
- WebSocket events, file upload/download, bounded streaming, resumability, quotas, and integrity verification.
- Browser download and Android Storage Access Framework integration.

The browser intentionally keeps file sending disabled until the security requirements above are implemented and tested.
