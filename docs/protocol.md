# LocalDrop LAN protocol (development draft)

This is the initial Android-hosted pairing API. It is not yet a secure file-transfer protocol.

## Development transport

- Android hosts HTTP on port `8765`.
- WebSocket events and file-byte endpoints are not implemented yet.
- CORS is currently permissive for local browser development.
- Do not use on untrusted Wi-Fi, for confidential transfers, or expose the port to the public internet.

A production release must provide authenticated encryption and browser-compatible certificate/trust bootstrap before sending credentials or file contents. Do not treat a pairing code or SHA-256 digest as a substitute for transport authentication.

## Session

The Android host creates a random session ID and six-digit display code. Sessions expire after 10 minutes.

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

The server limits pairing attempts per remote address for the lifetime of the session. This is a basic development guard, not a complete abuse-prevention system.

### Host approves peer

`POST /api/v1/session/{sessionId}/peers/{peerId}/approve`

The Android UI is the intended approval surface. The browser must request pairing again to observe the approved state.

## Not implemented

- File metadata negotiation or receiver-side transfer approval.
- Authenticated peer capability tokens.
- Encrypted transport and WebSocket events.
- File upload/download, bounded streaming, resumability, quotas, and integrity verification.
- Browser download and Android Storage Access Framework integration.

These omissions are intentional: the browser UI must not send file bytes until the transport and authorization design is complete.
