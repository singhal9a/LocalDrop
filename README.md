# LocalDrop

**Private, direct device-to-device file transfer over your local network.**

LocalDrop is designed for Android-to-Android and Android-to-Windows/Linux-browser transfers in both directions. The computer side requires only a modern browser; no desktop application or extension is part of the agreed product.

## Project status

**Early prototype — not a usable file-transfer release.** The current branch contains an Android LAN session host, browser pairing UI, a local WebRTC offer/answer signalling path, and cross-platform safety-number derivation scaffolding. Physical Android/browser interoperability and the safety-number comparison have not yet been validated together on real devices. **File sending and receiving are not implemented. Android-to-Android transfer is not implemented.**

The current pairing/signalling endpoint uses unencrypted HTTP and permissive CORS. Do not use it for confidential transfers or on untrusted networks. Keep this PR in draft until the release gates are met.

## Agreed product requirements

The canonical acceptance criteria are in [Product requirements](docs/product-requirements.md). They cover:

- Android ↔ Android transfers, with either Android device able to host.
- Android ↔ Windows/Linux browser transfers in both directions, with no desktop installation.
- Existing Wi-Fi/LAN first; Android hotspot / Wi-Fi Direct fallback only where the device and OS support it.
- QR pairing, nearby discovery where available, and manual address/code fallback.
- Explicit peer approval and per-transfer receiver approval.
- Direct WebRTC DataChannel file transport, manually compared DTLS safety number, bounded streaming, progress, cancellation, retry/resume, and SHA-256 integrity verification.
- No cloud file relay, external signalling/STUN/TURN dependency, account, analytics SDK, or remote file storage.
- A Send / Receive-first UI benchmarked against the usability patterns of ShareMe, without copying its network implementation.

## Repository layout

- `docs/product-requirements.md` — canonical product scope, UI acceptance criteria, ShareMe benchmark, milestones, and release gates.
- `docs/design-system.md` — reusable soft sage-and-sunshine palette, typography, shapes, motion, and cross-app design rules.
- `docs/test-plan.md` — step-by-step smoke test for the Android-hosted browser UI, pairing, and prototype identity flow.
- `docs/android-size-performance.md` — measured APK footprint and ABI/R8 optimization.
- `docs/release-signing.md` — stable signing key setup, package identity, and update versioning.
- `docs/architecture.md` — platform architecture and platform constraints.
- `docs/protocol.md` — current development pairing/signalling API and proposed transfer protocol.
- `docs/security-design.md` — threat model, transport decision, and security release gates.
- `docs/adr/0001-webrtc-safety-number.md` — WebRTC transport decision record.
- `web/` — browser client (React + TypeScript + Vite).
- `android/` — Android application (Kotlin + Jetpack Compose).

## Current prototype

### Browser

Requirements: Node.js 20+ and npm.

```bash
cd web
npm install
npm run dev
```

The browser can request pairing with an Android host and submit a WebRTC offer after host approval. It can display and compare the derived safety number. The current UI's file picker is only a local selection preview; no file bytes are sent or received.

### Android

The Android prototype starts a foreground Ktor service on port 8765, creates a temporary session, serves the compiled browser UI from the same root URL, accepts browser pairing using only the six-digit code, lets the user approve a peer, and lets the browser detect approval automatically. The Android DataChannel is observed but does not yet process application messages or file data. The Android home screen now shows Send and Receive choices; only Receive session hosting is currently available.

## Current limitations

- No usable file upload or download; Send and Receive are visible mode choices, but the actual file-transfer actions are not implemented.
- The PC browser UI is packaged inside the APK and should load at `http://<phone-lan-ip>:8765/` after a Receive session is started.
- No Android-to-Android peer discovery or transfer.
- No browser-side transfer queue, receiver approval, file save path, progress, cancellation, retry, or resume.
- No verified physical-device Android ↔ Chrome/Edge/Firefox interoperability.
- No verified hotspot / Wi-Fi Direct fallback.
- HTTP signalling and permissive CORS are development-only; security hardening is still required.

## Android build and update compatibility

- The package ID remains `app.localdrop`; app display-name changes must not change it.
- CI assigns an increasing `versionCode` from the workflow run number.
- ABI-specific APKs and R8-shrunk release builds reduce unnecessary packaged native code.
- Configure the persistent signing key using [release signing](docs/release-signing.md). Earlier prototype builds used ephemeral debug certificates; the first persistent-key APK requires one uninstall/reinstall migration. Later APKs can update in place.

## Security principles

- File bytes must never pass through a third-party service.
- Authenticate the negotiated peer identities before authorizing application data.
- Require explicit receiver approval for every incoming transfer.
- Use DTLS-protected WebRTC DataChannels; a checksum is not authentication.
- Stream bounded chunks; do not load entire large files into memory.
- Verify SHA-256 after transfer and reject unsafe filenames.
- Close sessions and revoke peer capabilities when they expire or are stopped.
- Show privacy facts only when they are verified from the active session.

## Delivery order

1. Validate and harden the direct Android/browser WebRTC channel and safety-number verification on real devices.
2. Implement receiver-approved file transfer in both directions, including bounded streaming, progress, cancellation, integrity checks, and recovery.
3. Implement native Android-to-Android discovery and transfers, with either Android device able to host.
4. Deliver the full Send / Receive UX and tested hotspot / Wi-Fi Direct fallback where supported.

See [product requirements](docs/product-requirements.md), [architecture](docs/architecture.md), [protocol](docs/protocol.md), [security design](docs/security-design.md), and [ADR 0001](docs/adr/0001-webrtc-safety-number.md).
