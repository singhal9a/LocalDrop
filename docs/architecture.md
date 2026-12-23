# LocalDrop architecture

## Product shape

LocalDrop is a local-network transfer tool, not a messaging service. The first milestone deliberately uses an Android-hosted HTTP server because Android can listen on a LAN port while an ordinary desktop browser can connect to it.

## Components

### Android

- Kotlin + Jetpack Compose UI.
- Android Storage Access Framework for file selection and save destinations.
- Embedded Ktor server for LAN HTTP endpoints and streaming.
- Android NSD/mDNS for discovery; QR/manual address entry as fallback.
- Foreground service only while a user-visible transfer session is active.
- Room only if transfer history is added; file contents are never stored in a database.

### Browser

- React + TypeScript + Vite.
- File selection through browser file inputs.
- Fetch streaming for upload/download and WebSocket for session events.
- QR scan or manual address/code entry.
- No service worker or remote backend required for LAN mode.

### Future peer modes

- Android ↔ Android: NSD/mDNS discovery, then direct authenticated session.
- Browser-hosted session: WebRTC DataChannel, with a local signaling exchange. A browser cannot bind an arbitrary TCP/HTTP listener, so this mode is not the same as Android-hosted HTTP.
- Wi-Fi Direct / hotspot: Android platform support varies by OS and OEM. Desktop support is inconsistent; the app must clearly explain when a user needs to join the host's hotspot manually.

## LAN flow (first milestone)

1. Host starts a session and binds a server to the active LAN interface.
2. Host displays an address, short pairing code, and QR code.
3. Peer opens the browser page and enters/scans the session details.
4. Peer proves possession of the short-lived capability; host approves the peer.
5. Peer lists approved transfer actions; sender streams file data in bounded chunks.
6. Receiver writes to a temporary destination, verifies SHA-256, then finalizes the file.
7. Session expires or user stops it; server and credentials are closed.

## Security boundaries

- Use TLS where a trusted local certificate can be established, or a vetted authenticated encrypted transport. Do not silently downgrade to plaintext for sensitive transfers.
- A pairing code is for user-friendly rendezvous, not a long-term secret. Use a high-entropy random session capability and rate-limit attempts.
- SHA-256 detects corruption; it does not authenticate the sender.
- Never expose arbitrary filesystem paths. Use SAF URIs on Android and browser-provided file handles/streams.
- Sanitize display names and prevent path traversal, overwrite surprises, and MIME-based trust decisions.
- Keep sessions short-lived, require approval, and show connected peer + active transfer state.
- Do not log filenames, file contents, pairing secrets, or tokens.

## Non-goals

- Cloud storage, cloud relay, account sign-in, public file links.
- Automatic acceptance of incoming files.
- Claiming that a local network is inherently trusted.
- Promising Wi-Fi Direct compatibility with every Windows/Linux device.

## Milestones

### M1 — Android host + browser

Implement host session lifecycle, pairing, approval, file upload/download, streaming, progress, and integrity verification.

### M2 — Android peer

Add Android peer discovery and the same transfer protocol over LAN.

### M3 — Browser host

Add WebRTC DataChannel transfer with browser-hosted signaling. Preserve explicit peer approval and session expiry.

### M4 — fallback connectivity

Add Android Wi-Fi Direct / hotspot flow, with clear manual join instructions for unsupported desktop cases.
