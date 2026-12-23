# LocalDrop

**Private, direct device-to-device file transfer over your local network.**

LocalDrop is an open-source project for transferring files between Android devices and desktop browsers without uploading files to a cloud service.

## Project status

Early development. The repository currently contains the product architecture, protocol contract, and browser client foundation. Android transport implementation and device testing are the next milestones.

## Goals

- Android ↔ Android transfers.
- Android ↔ Windows/Linux browser transfers in both directions.
- Prefer an existing Wi-Fi LAN; provide a Wi-Fi Direct / hotspot fallback where platform APIs permit.
- Either device can initiate a session.
- No cloud file relay, account requirement, analytics SDK, or remote file storage.
- Explicit receiver approval, short-lived pairing, integrity checks, and visible transfer progress.

## Repository layout

- `docs/architecture.md` — architecture and platform constraints.
- `docs/protocol.md` — initial LAN session and transfer protocol.
- `web/` — browser client (React + TypeScript + Vite).
- `android/` — Android application (Kotlin; implementation to follow).

## Development

### Browser

Requirements: Node.js 20+ and npm.

```bash
cd web
npm install
npm run dev
```

The browser client is an early UI/protocol scaffold. It expects an Android-hosted LocalDrop endpoint on the same LAN; the Android server is not implemented yet.

### Android

Open the `android/` directory in a current Android Studio release after the Gradle project is added. Android LAN server, discovery, and platform-specific hotspot support are staged milestones.

## Security principles

- Never transmit file bytes to a third-party service.
- Pair using a short-lived session code or QR code and a cryptographically random capability token.
- Require receiver approval before accepting incoming files.
- Use authenticated encrypted transport; do not treat a checksum as authentication.
- Stream files in bounded chunks; avoid loading entire files into memory.
- Verify SHA-256 after transfer and reject path traversal / unsafe filenames.
- Bind the local server to the intended network interface and close it when the session ends.

## Roadmap

1. Android-hosted LAN server + browser upload/download, pairing, approval, progress, and SHA-256.
2. Android-to-Android discovery and transfer over LAN.
3. Browser-hosted sessions using WebRTC DataChannels (browsers cannot open arbitrary listening TCP/HTTP ports).
4. Wi-Fi Direct / hotspot fallback and interoperability testing.

See [architecture](docs/architecture.md) and [protocol](docs/protocol.md).
