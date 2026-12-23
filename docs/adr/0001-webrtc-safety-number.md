# ADR 0001: Authenticate WebRTC DataChannels with a verified safety number

- Status: **Prototype direction selected; not production-approved**
- Date: 2026-12-23
- Scope: Android-hosted and browser-hosted peer data channels

## Context

A browser cannot bind an arbitrary TCP/HTTP listening port. Self-signed HTTPS also has a serious browser UX limitation: browser JavaScript cannot read and pin the server certificate, and asking users to bypass certificate warnings is not an acceptable trust bootstrap.

WebRTC DataChannels provide browser-native, encrypted data transport using DTLS. The signaling channel (SDP and ICE exchange) is not inherently trusted, so DTLS encryption alone does not prevent an active signaling intermediary from establishing two separate encrypted connections.

## Decision for the next prototype

Prototype WebRTC DataChannels for the data plane, with a manually compared safety number on both devices before any file transfer is enabled.

1. One peer creates a random 128-bit session nonce and a role-bound peer ID. The signaling exchange carries the nonce, session ID, peer IDs, offer SDP, answer SDP, and ICE candidates. Signaling may be HTTP during development because it carries no file bytes or reusable bearer capability.
2. Both peers extract the single unique SHA-256 DTLS certificate fingerprint from the offer and answer SDP. If either SDP contains zero or multiple distinct SHA-256 fingerprints, fail closed.
3. Both peers derive the same eight-digit safety number from the versioned canonical transcript: session nonce, initiator peer ID + offer fingerprint, responder peer ID + answer fingerprint.
4. Display the number prominently on both devices. The users must compare all eight digits over a trusted side channel or by viewing both screens together. Either side can reject. A mismatch, timeout, or rejected comparison closes the peer connection.
5. Only after both sides confirm the match may the application authorize a DataChannel for file metadata and bytes. Receiver approval is still required for every transfer.
6. Configure ICE without third-party STUN/TURN services for the LAN-only prototype. Do not add a relay service or silently fall back to cloud connectivity.

A signaling attacker that substitutes DTLS identities creates different fingerprints on the two legs, so the safety numbers should differ. This relies on both endpoints using the same canonical transcript and on users actually comparing the numbers. The eight-digit code is a manual authentication check, not a password or bearer token.

## Android implementation requirement

Use a maintained Android WebRTC implementation compatible with the browser's WebRTC stack. Do not implement DTLS, SRTP, ICE, or SDP parsing from scratch. Pin and review the selected library version, its native ABI coverage, licensing, security update cadence, and Android SDK compatibility before adding it to the app.

## Known risks to validate

- Chrome/Chromium and Firefox SDP formatting and fingerprint behavior.
- Android native WebRTC SDP fingerprint parsing and identical transcript derivation.
- LAN-only ICE candidate gathering and connectivity, including browser mDNS host candidates.
- Network changes, VPNs, client isolation on Wi-Fi access points, and IPv4/IPv6 behavior.
- DataChannel backpressure and bounded chunk streaming.
- Correct teardown on mismatch, cancel, disconnect, and session expiry.

## Rejected approaches

- **Plain HTTP file transfer:** no confidentiality or integrity against LAN attackers.
- **Self-signed HTTPS plus “ignore the warning”:** users cannot safely authenticate the certificate this way, and JavaScript cannot pin the certificate.
- **Pairing code as encryption key or bearer token:** six digits are too low entropy and are not a transport identity.
- **Custom encryption over WebSocket:** do not invent a cryptographic protocol.

## Exit criteria

This decision remains provisional until a working browser-to-Android proof of concept passes automated transcript tests and physical-device interoperability tests. No file transfer endpoint or UI should be enabled before the safety-number comparison and per-transfer receiver approval are enforced on both sides.
