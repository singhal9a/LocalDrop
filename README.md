# LocalDrop

**Private, direct device-to-device file transfer over your local network.**

LocalDrop is an open-source project for transferring files between Android devices and desktop browsers without uploading files to a cloud service.

## Project status

Early development. The repository includes an Android LAN pairing-host scaffold and a browser pairing UI. **File transfer is not implemented.** The current HTTP pairing scaffold is development-only and must not be used for confidential transfers or untrusted networks.

## Goals

- Android ↔ Android transfers.
- Android ↔ Windows/Linux browser transfers in both directions.
- Prefer an existing Wi-Fi LAN; provide a Wi-Fi Direct / hotspot fallback where platform APIs permit.
- Either device can initiate a session.
- No cloud file relay, account requirement, analytics SDK, or remote file storage.
- Explicit receiver approval, short-lived pairing, integrity checks, and visible transfer progress.

## Repository layout

- `docs/architecture.md` — architecture and platform constraints.
- `docs/protocol.md` — implemented development pairing API and security gates.
- `docs/security-design.md` — threat model, transport decision, and release gates.
- `web/` — browser client (React + TypeScript + Vite).
- `android/` — Android application (Kotlin).

## Development

### Browser

Requirements: Node.js 20+ and npm.

```bash
cd web
npm install
npm run dev
```

The browser client is an early UI/protocol scaffold. It can request pairing with an Android host on the same LAN; it does not send file bytes.

### Android

Open the `android/` directory in Android Studio with JDK 17 and Android SDK 35. The current scaffold starts a foreground Ktor server on port 8765 and supports temporary sessions, pairing requests, and manual peer approval. Device/browser interoperability and an Android build have not yet been verified.

## Current milestone limitations

The pairing server uses development HTTP and permissive CORS. It is not safe for confidential transfers or untrusted networks. No file-byte endpoints exist, and the browser intentionally does not upload files. Authenticated transport, browser identity verification, origin restrictions, peer capabilities, per-transfer receiver approval, bounded streaming, and integrity verification are required before file transfer is enabled.

## Security principles

- Never transmit file bytes to a third-party service.
- Authenticate the peer/host before sending credentials or files.
- Require receiver approval before accepting incoming files.
- Use authenticated encryption; a checksum is not authentication.
- Stream files in bounded chunks; avoid loading entire files into memory.
- Verify SHA-256 after transfer and reject unsafe filenames.
- Close sessions and revoke capabilities when they expire.

## Roadmap

1. Validate an authenticated browser-to-Android transport and identity-verification UX.
2. Add approved-peer capabilities, receiver-approved file streaming, progress, and SHA-256 verification.
3. Add Android-to-Android discovery and transfer over LAN.
4. Add browser-hosted sessions and Wi-Fi Direct / hotspot fallback, then interoperability testing.

See [architecture](docs/architecture.md), [protocol](docs/protocol.md), and [security design](docs/security-design.md).
