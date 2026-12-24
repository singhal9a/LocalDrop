# LocalDrop architecture

The canonical product scope, cross-platform flows, UI acceptance criteria, ShareMe benchmark, and release gates are maintained in [product requirements](product-requirements.md).

## Product shape

LocalDrop is a local-network transfer tool, not a messaging service. Android can host a local signaling/control endpoint; browser-to-Android file bytes are intended to use a direct WebRTC DataChannel rather than an unauthenticated HTTP upload. The current branch has a pairing/signalling and safety-number prototype only: end-to-end identity verification is not yet device-validated, and file transfer is not implemented.

## Components

### Android
- Kotlin + Jetpack Compose UI.
- Android Storage Access Framework for file selection and save destinations.
- Ktor for local session/signaling endpoints only; do not expose file-byte routes over the current development HTTP server.
- Maintained native WebRTC stack for DTLS-encrypted DataChannels.
- Android NSD/mDNS for discovery; QR/manual address entry as fallback.
- Foreground service only while a user-visible transfer session is active.
- Room only if transfer history is added; file contents are never stored in a database.

### Browser
- React + TypeScript + Vite.
- Browser-native `RTCPeerConnection` and `RTCDataChannel`.
- File selection through browser file inputs and bounded Blob/File streaming.
- Local signaling exchange for SDP and ICE; no remote signaling service is required for LAN mode.
- QR scan or manual address/code entry.
- No service worker or remote backend required for LAN mode.

### Peer modes
- Android ↔ Android: NSD/mDNS discovery, then direct authenticated WebRTC DataChannel or a separately reviewed native transport.
- Android ↔ desktop browser: Android hosts rendezvous/signaling; WebRTC DataChannel carries file bytes after both peers compare a safety number derived from the negotiated DTLS fingerprints.
- Browser-hosted session: an optional later architecture direction, not part of the initial agreed release scope. A browser cannot bind an arbitrary TCP/HTTP listener, so it would require a different local rendezvous design.
- Wi-Fi Direct / hotspot: Android platform support varies by OS and OEM. Desktop support is inconsistent; explain when a user must join the host's hotspot manually.

## Browser-to-Android security flow (prototype target)

1. Host creates a short-lived session and random 128-bit nonce.
2. Peers exchange SDP and ICE signaling data on the local network. Signaling is not trusted and must never carry file bytes or reusable transfer capabilities.
3. Both peers derive an eight-digit safety number from the same canonical transcript containing the nonce, role-bound peer IDs, and offer/answer SHA-256 DTLS fingerprints.
4. Users compare all digits on both screens. Any mismatch or rejection closes the peer connection. No file transfer is enabled before confirmation on both sides.
5. Host explicitly approves the peer. Every proposed incoming transfer requires receiver approval.
6. DataChannel streams bounded chunks with backpressure. Receiver writes to a temporary destination, verifies SHA-256, then finalizes the file.
7. Session expiry or user stop closes peer connections and revokes capabilities.

## Security boundaries

- WebRTC DTLS is the intended data-channel protection. The manually compared safety number must authenticate the negotiated DTLS identities against a signalling MITM on both endpoints. The current prototype has not yet proven this end to end on real devices.
- Pairing codes are rendezvous aids, not bearer tokens or encryption keys.
- SHA-256 detects file corruption; it does not authenticate the sender.
- Use only LAN ICE candidates in the first prototype; no third-party STUN/TURN or relay.
- Never expose arbitrary filesystem paths. Use SAF URIs on Android and browser-provided file streams.
- Sanitize display names and prevent path traversal, overwrite surprises, and MIME-based trust decisions.
- Keep sessions short-lived, require peer and per-transfer approval, and show connected peer + active transfer state.
- Do not log filenames, file contents, pairing secrets, or tokens.

## Non-goals

- Cloud storage, cloud relay, account sign-in, public file links.
- Automatic acceptance of incoming files.
- Claiming that a local network is inherently trusted.
- Promising Wi-Fi Direct compatibility with every Windows/Linux device.

## Milestones

### M1 — Prove the secure Android host + browser channel
- Validate and harden the existing local signalling and WebRTC offer/answer scaffolds.
- Verify matching safety numbers on both endpoints using real Android devices and desktop browsers; fail closed on mismatch or tampering.
- Add peer-scoped authorization and mutual identity confirmation.
- Only after the transport gate passes, implement per-transfer receiver approval, bounded streaming, progress, cancellation, cleanup, and SHA-256 verification.

### M2 — Android peer
Add Android peer discovery and the same authenticated peer protocol over LAN.

### M3 — Fallback connectivity
Add Android Wi-Fi Direct / hotspot flow with capability detection and clear manual join instructions for unsupported desktop cases.

### M4 — UX, recovery, and compatibility
Complete the Send / Receive UI, transfer history, interruption recovery/resume, and the tested Android/browser compatibility matrix.

### Later / optional — Browser host
Consider browser-hosted signalling only if it adds real value without weakening the local-only trust model.

### Archived fallback note
The fallback architecture must detect Android OS/OEM capabilities and must not promise universal Windows/Linux compatibility.
