# Android app

The Android LAN-host milestone is now scaffolded.

## Requirements

- Android Studio with JDK 17
- Android SDK 35
- A physical Android device and desktop/browser on the same Wi-Fi for LAN testing

Open the `android/` directory in Android Studio and run the `app` configuration.

## Current functionality

- Starts a foreground service hosting a Ktor CIO server on port `8765`.
- Creates a 10-minute session with a session ID and six-digit pairing code.
- Accepts browser pairing requests at `POST /api/v1/session/{sessionId}/pair`.
- Shows pending peers in the Android UI and allows explicit host approval.
- Applies a basic per-remote-address pairing-attempt limit.

## Development limitations

This is a development-only pairing scaffold. The first LAN endpoint currently uses HTTP and permissive CORS to enable local browser integration. Pairing codes and metadata are therefore not protected against a hostile LAN observer or malicious web origin. Use only on a trusted private network, do not use it for confidential files, and do not expose port 8765 to the public internet.

File upload/download endpoints are intentionally absent. Before file bytes or bearer credentials are sent, implement authenticated encryption with a browser-compatible trust/bootstrap flow, origin restrictions, robust authorization, and tests. A SHA-256 digest alone is not authentication.

## Planned next steps

1. Establish authenticated encrypted browser-to-Android transport and a safe certificate/trust bootstrap.
2. Add approved-peer capabilities, transfer approval, bounded streaming, quotas, temporary files, and SHA-256 verification.
3. Add browser download and transfer event progress.
4. Add NSD discovery and Android-to-Android peer mode.
