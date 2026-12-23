# LocalDrop LAN protocol (initial draft)

This document defines the first Android-hosted LAN API. It is a draft and must be reviewed alongside the implementation before being considered stable.

## Transport

- HTTP for request/response and streamed file bodies.
- WebSocket at `/api/events` for live session events.
- Host binds only to the active LAN interface, not all interfaces by default.
- The implementation must provide authenticated encryption. Do not ship a production mode that sends files or bearer credentials over unauthenticated plaintext HTTP.

## Session lifecycle

### Host creates session

`POST /api/v1/session`

Response:

```json
{
  "sessionId": "opaque-id",
  "pairingCode": "six-digit-display-code",
  "expiresAt": "2026-12-23T12:30:00Z"
}
```

The host also creates a cryptographically random capability secret. It must not be embedded in logs or exposed in a QR code that can be casually photographed and reused indefinitely. QR payload should be short-lived and scoped to this session.

### Peer requests pairing

`POST /api/v1/session/{sessionId}/pair`

Request:

```json
{ "pairingCode": "123456", "deviceName": "Desktop browser" }
```

Response indicates pending approval. The host must explicitly approve or reject the peer.

### Host approves peer

`POST /api/v1/session/{sessionId}/peers/{peerId}/approve`

After approval, the peer receives a short-lived bearer capability over the protected transport. Tokens are session-scoped and revocable.

## Transfer operations

### Create transfer

`POST /api/v1/transfers`

Metadata includes safe display filename, declared size, and expected SHA-256. The receiver can approve or reject before bytes are accepted.

### Upload bytes

`PUT /api/v1/transfers/{transferId}/content`

- Stream request body; do not buffer whole files in memory.
- Enforce configurable file-size and total-session quotas.
- Use bounded chunks / backpressure.
- Write to a temporary file and atomically finalize only after successful verification.

### Download bytes

`GET /api/v1/transfers/{transferId}/content`

Only approved peers can read an explicitly approved transfer.

### Status and events

`GET /api/v1/transfers/{transferId}`

WebSocket events include peer approval, transfer queued, progress, completed, failed, and session closed. Events must not include file contents or secrets.

## Integrity and filename handling

- Calculate SHA-256 while streaming on both sides.
- Compare final digest before making the file visible as complete.
- Treat all client metadata as untrusted.
- Normalize display names; reject path separators, control characters, dot segments, and reserved device names where relevant.
- Never accept a client-provided destination path.

## Error shape

```json
{
  "error": {
    "code": "PEER_NOT_APPROVED",
    "message": "The host has not approved this device."
  }
}
```

Do not return stack traces, local paths, secrets, or sensitive host details.

## Compatibility

Version the API under `/api/v1`. Unknown required protocol features must fail closed rather than silently weakening security.
