# Android app

The current Android app is an early LAN-host and WebRTC-signalling prototype. It is not yet a usable file-transfer app and has not been validated with a browser on a physical device.

## Requirements

- JDK 17
- Android SDK 35
- A physical Android device and desktop/browser on the same Wi-Fi for LAN testing

Open the `android/` directory in Android Studio with JDK 17 and Android SDK 35, or use the repository's GitHub Actions workflow to build the debug APK.

## Implemented prototype scaffold

- Starts a foreground service hosting a Ktor CIO server on port `8765`.
- Creates a 10-minute session with a session ID and six-digit pairing code.
- Accepts browser pairing requests at `POST /api/v1/session/{sessionId}/pair`.
- Shows pending peers in the Android UI and allows explicit host approval.
- Applies a basic per-remote-address pairing-attempt limit.
- Accepts an SDP offer from an already approved browser peer at `POST /api/v1/session/{sessionId}/webrtc/offer`.
- Uses the prefixed Android WebRTC library to create an answer and gather LAN ICE candidates; no STUN/TURN servers are configured.
- Derives a safety number from the session nonce, peer roles, and SDP DTLS fingerprints, then displays it in the Android peer list.

## What is not implemented or verified

- The Android DataChannel does not process application messages or file bytes.
- The browser cannot send or receive files; its file picker only previews local selection.
- No per-transfer receiver approval, file destination, bounded streaming, transfer progress, cancellation, retry/resume, or SHA-256 file verification exists.
- Android-to-Android discovery and transfer do not exist.
- The browser and Android WebRTC paths have not been exercised together on physical devices. Matching safety numbers and real LAN connectivity are not yet validated.
- QR pairing, nearby discovery, hotspot / Wi-Fi Direct fallback, and the complete Send / Receive UI are future product requirements.

## Development security limitations

The pairing/signalling endpoint currently uses unencrypted HTTP and permissive CORS. Pairing codes, SDP, and metadata are therefore not protected against a hostile LAN observer or malicious web origin. This is a development prototype: do not use it for confidential transfers, do not expose port 8765 to the public internet, and do not treat the current build as a secure file-transfer release.

The Android INTERNET permission is used for local sockets; it does not by itself mean that files are sent to the internet. The release requirement is to keep all file bytes on a direct local peer connection and avoid external services.

See [product requirements](../docs/product-requirements.md), [architecture](../docs/architecture.md), [protocol](../docs/protocol.md), [security design](../docs/security-design.md), and [ADR 0001](../docs/adr/0001-webrtc-safety-number.md).
