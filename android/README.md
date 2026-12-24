# Android app

The current Android app is an early LAN-host and WebRTC-signalling prototype. It is not yet a usable file-transfer app and has not been validated with a browser on a physical device. The compiled browser UI is packaged in the APK and served by the phone at the root LAN URL.

## Requirements

- JDK 17
- Android SDK 35
- A physical Android device and desktop/browser on the same Wi-Fi for LAN testing

Open the `android/` directory in Android Studio with JDK 17 and Android SDK 35, or use the repository's GitHub Actions workflow to build the debug APK.

The APK build must include the browser bundle. Before building locally, run:

```bash
cd web
npm install
npm run build
mkdir -p ../android/app/src/main/assets/web
cp -R dist/. ../android/app/src/main/assets/web/
```

The GitHub Actions Android job performs these steps automatically.

## Implemented prototype scaffold

- Starts a foreground service hosting a Ktor CIO server on port `8765`.
- Serves the compiled React browser UI from `GET /` and its JavaScript/CSS assets from `/assets/*`; the computer opens the same address shown on Android.
- Provides visible Send and Receive choices; Receive can start the current Android-hosted pairing session, while Send is explicitly marked as not yet implemented.
- Creates a 10-minute session with a session ID and six-digit pairing code.
- Accepts browser pairing by six-digit code at `POST /api/v1/pair`; returns the session ID internally to the browser.
- Shows pending peers in the Android UI and allows explicit host approval. The browser polls approval status, then automatically negotiates WebRTC so users do not re-enter the code or press a second connect button.
- Applies a basic per-remote-address pairing-attempt limit.
- Accepts an SDP offer from an already approved browser peer at `POST /api/v1/session/{sessionId}/webrtc/offer`.
- Uses the prefixed Android WebRTC library to create an answer and gather LAN ICE candidates; no STUN/TURN servers are configured.
- Derives a safety number from the session nonce, peer roles, and SDP DTLS fingerprints, then displays it in the Android peer list.

## Open the PC browser page

1. Connect the Android phone and computer to the same Wi-Fi network.
2. In LocalDrop, select **Receive → Start receiving**.
3. Note the full address displayed in the active session, for example `http://192.168.1.25:8765`.
4. Enter that exact address in the computer browser. The LocalDrop web app should load directly from the phone.
5. The browser host-address field should be pre-filled from the page origin. Enter only the six-digit pairing code shown on Android and select Connect.
6. Approve the pending browser on Android. The browser should detect approval automatically; no session UUID is required.

Do not start Vite separately for this test. Vite is only for web development; normal PC testing should use the web UI embedded in the Android APK.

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
