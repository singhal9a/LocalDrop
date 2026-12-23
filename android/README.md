# Android app

The Android application is the first LAN host implementation target.

Planned stack:
- Kotlin + Jetpack Compose
- Ktor embedded server for streaming HTTP and WebSocket events
- Android NSD/mDNS discovery
- Storage Access Framework for file access
- Foreground service while a transfer session is active

The Gradle application module will be introduced with the first Android implementation milestone. The browser UI currently documents and previews the pairing flow, but it is not yet connected to a running Android server.

Do not add broad storage permissions or a cloud upload dependency. Use SAF URIs and stream through bounded buffers.
