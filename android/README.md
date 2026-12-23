# Android app

The Android LAN-host milestone is scaffolded but not yet build- or device-verified.

## Requirements

- Android Studio with JDK 17
- Android SDK 35
- A physical Android device and desktop/browser on the same Wi-Fi for LAN testing

Open the `android/` directory in Android Studio and run the `app` configuration.

## Current scaffold

- Starts a foreground service hosting a Ktor CIO server on port `8765`.
- Creates a 10-minute session with a session ID and six-digit pairing code.
- Accepts browser pairing requests at `POST /api/v1/session/{sessionId}/pair`.
- Shows pending peers in the Android UI and allows explicit host approval.
- Applies a basic per-remote-address pairing-attempt limit.

## Development limitations

The pairing endpoint currently uses HTTP and permissive CORS to enable local browser integration. Pairing codes and metadata are therefore not protected against a hostile LAN observer or malicious web origin. Use only on a trusted private network, do not use it for confidential files, and do not expose port 8765 to the public internet.

File upload/download and WebRTC signaling endpoints are intentionally absent. The browser's selected files remain local and sending is disabled. See [the security design](../docs/security-design.md) and [ADR 0001](../docs/adr/0001-webrtc-safety-number.md) for the proposed WebRTC DataChannel transport and identity-verification requirements.

## Next steps

1. Select and review a maintained Android WebRTC library.
2. Implement local SDP/ICE signaling and LAN-only ICE candidate exchange.
3. Implement the same canonical DTLS fingerprint transcript and safety-number comparison on Android.
4. Test browser-to-Android and Android-to-browser DataChannels on Chrome/Chromium and Firefox.
5. Add peer-scoped authorization and receiver-approved, bounded file streaming only after identity verification passes.
