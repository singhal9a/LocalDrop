# LocalDrop product requirements and acceptance criteria

**Status:** Canonical product scope for the LocalDrop build. Requirements below are targets, not claims that the current prototype already implements them.

## 1. Product promise

LocalDrop transfers files directly between nearby devices on a local network. File contents must not be uploaded to cloud storage, sent through a third-party relay, or routed through an external signaling service. No account, subscription, advertising SDK, analytics SDK, or remote file storage is required.

"Local-only" is a runtime property, not a marketing label: the app must use only local peers and local network paths for a transfer. The UI must not make stronger privacy claims than the current session can verify. Android's network permission is needed to open local sockets; that permission alone does not mean files are sent to the internet.

## 2. Supported devices and transfer directions

| Source | Destination | Required experience |
|---|---|---|
| Android | Android | Native LocalDrop app on both devices; direct LAN transfer |
| Android | Windows/Linux | Android app + browser on the computer; no desktop installation |
| Windows/Linux browser | Android | Browser selects files and sends them to the Android app; no desktop installation |

Transfers must work in both directions for every supported device pairing. Sender and receiver roles are independent of which Android device hosts the temporary session.

For Android-to-Android transfers, either Android device must be able to host the session. For Android-to-computer transfers, the Android app provides the temporary local session/control endpoint and the computer browser acts as the sending or receiving peer. A browser-hosted desktop server is not required for the initial product unless separately agreed.

## 3. Connectivity

1. Prefer the existing Wi-Fi/LAN connection. Do not require an internet connection or mobile data.
2. Detect and explain common LAN restrictions, including guest Wi-Fi/client isolation, VPN routing, and networks that block peer-to-peer traffic. Being on the same SSID is not proof that peers can reach one another.
3. Provide a supported Android hotspot / Wi-Fi Direct fallback where Android version and device/OEM APIs permit it. Explain when the user must manually join a hotspot. Never imply universal compatibility.
4. Do not silently fall back to public STUN/TURN, a cloud relay, or another remote service. If a direct local connection cannot be made, explain the limitation and stop.
5. Use short-lived sessions and stop advertising/listening when the user ends the session or the session expires.

## 4. Pairing and peer trust

- Provide QR pairing as the primary easy path, plus manual local address + six-digit pairing code as a fallback. The long session UUID is exchanged automatically and must not be a user-entered field.
- Discover nearby Android peers on the LAN where supported; QR/manual entry remains available when discovery is blocked.
- Show the connecting device clearly and require explicit approval on the receiving/hosting device.
- Pairing codes are short-lived rendezvous aids, not encryption keys or long-lived bearer credentials. After host approval, the browser must detect approval automatically without asking the user to submit the code again.
- Authenticate the negotiated WebRTC DTLS peer identities with the agreed safety-number comparison on both endpoints. A mismatch, rejection, timeout, or failed verification must close the connection.
- Approval to pair is not blanket approval to receive files. Every incoming transfer requires a separate approval showing filenames, sizes, and source device.
- Scope authorization to one peer and one session; revoke it when the peer is removed, the session stops, or the session expires.

## 5. Transfer features

- Select multiple files in one operation.
- Android file selection must use the system document picker / MediaStore access and must not request broad filesystem access without a clear need.
- Provide useful categories or shortcuts for common content (photos, videos, audio, documents, downloads, and other files) while retaining a general file picker.
- The browser must support multi-file selection and drag-and-drop where available. Directory upload/download support is browser-dependent; provide a clear ZIP or multi-file fallback rather than promising universal folder access.
- Show a transfer queue with file name, size, source/destination, state, progress, speed, and errors. Show an overall batch progress summary.
- Support cancel and retry. Implement resumable transfers so an interrupted large transfer can continue without restarting from byte zero, after single-stream correctness and integrity checks are proven.
- Stream in bounded chunks with backpressure. Do not load an entire large file into memory.
- Verify each completed file with SHA-256 before publishing it as complete. Remove or clearly label partial files after failure/cancellation.
- Provide a completed/failed transfer history without storing file contents. Do not log filenames, content, pairing secrets, or credentials by default.

## 6. UI and interaction requirements

The UI should be simple, fast to understand, and familiar to people who have used ShareMe, while remaining visually distinct and privacy-transparent. Apply the shared soft sage-and-sunshine visual system in [design-system.md](design-system.md): warm off-white canvas, sage/forest hierarchy, restrained sunshine-yellow highlights, rounded surfaces, readable contrast, and a short skippable launch reveal crediting Ankit Singhal.

### Android

- Home screen with clear **Send** and **Receive** entry points.
- Send flow: choose a nearby peer, choose one or more files using categories/recents plus the system picker, review the selection, and send only after the receiver approves.
- Receive flow: start a temporary receive session, show a scannable QR code and manual connection details, show pending peer requests, and let the user approve or reject.
- Pairing/verification screen: identify the other device, display the full safety number on both endpoints, and make mismatch/rejection behavior explicit.
- Incoming-transfer approval screen: show source device, file names, individual sizes, and total size before accepting.
- Active-transfer screen: visible progress, speed, current file/batch, pause/resume where supported, cancel, and clear failure/retry messaging.
- Completion screen: show successful files and integrity verification status; make failed/partial files distinguishable.
- Session controls: show the local network/session state and a clear Stop/Disconnect action.

### Windows/Linux browser

- The production browser UI is bundled inside the Android APK and served from the phone's local HTTP server at its root URL (for example, `http://192.168.x.x:8765/`). No separate development server is required for normal use.
- No desktop application or browser extension installation.
- Landing page explains the local-only connection and offers clear **Send to phone** / **Receive from phone** actions.
- Connect by scanning a QR code where the device/browser supports it, or by opening the phone-served page and entering only the six-digit short-lived code. Session IDs are exchanged automatically.
- Sending flow supports drag-and-drop and multi-file selection, selected-file review, and transfer progress.
- Receiving flow allows explicit acceptance and normal browser downloads; multi-file/folder constraints must be explained.
- Make connection, identity verification, receiver approval, transfer, completion, and error states visually distinct.

### Privacy transparency

Display only facts that the app can verify in the active session: local peer address/connection state, whether a direct peer connection is established, whether any relay is configured (it must not be), session expiry, and transfer integrity state. Do not display decorative "100% private", "offline", or "encrypted" badges unless the underlying runtime state supports the claim.

## 7. Security and implementation boundaries

- Android native Kotlin owns LAN hosting, permissions, file access, lifecycle, and foreground transfer execution.
- Android file access uses Storage Access Framework / MediaStore URIs; browser file access uses browser-provided File/Blob APIs.
- WebRTC DataChannels are the selected cross-platform data plane. File bytes must not pass through the HTTP signaling endpoint.
- DTLS encryption plus a successfully compared safety number is required before file bytes are authorized. HTTP signaling remains untrusted and must be protected against hostile origins, CSRF, malformed requests, resource exhaustion, and replay.
- No public STUN/TURN servers or cloud relay in the local-only product path.
- Sanitize filenames, prevent path traversal and overwrite surprises, enforce file/session/concurrency/idle limits, bound chunks and queues, handle backpressure, and clean temporary data on failure.
- Keep file transfer in a foreground service on Android while a visible transfer is active; do not rely on background WebView/browser JavaScript to finish large transfers.
- A checksum detects corruption; it does not authenticate the sender. Keep identity verification and file-integrity verification as separate steps.

## 8. ShareMe benchmark

Use Xiaomi ShareMe as a workflow benchmark for:
- a clear Send / Receive mental model;
- QR-based receiver pairing and nearby-device discovery;
- easy-to-browse media/file categories;
- offline transfers without mobile data or internet;
- large-file handling and recovery from interrupted transfers;
- a practical computer workflow over the local network.

Do not copy ShareMe's underlying implementation blindly. Xiaomi documents a phone-to-phone QR/discovery flow, and a computer workflow in which the phone exposes an FTP address for the computer to browse/download. LocalDrop's agreed differentiators are browser-based computer transfers in both directions, direct peer-to-peer encrypted transport with manual identity verification, explicit per-transfer receiver approval, and no third-party relay. Any differences in ShareMe's current behavior must be checked against current official documentation before being treated as requirements.

## 9. Delivery milestones and release gates

### M0 — Foundation (current prototype)
- Android temporary LAN host and pairing approval.
- Package the production browser UI and its assets inside the Android APK and serve them from the same local address as the pairing API.
- Show Send and Receive choices on Android and in the browser; explicitly mark the file-transfer actions as unavailable until the transfer protocol is implemented.
- Browser pairing UI.
- WebRTC offer/answer signaling and safety-number derivation scaffolding.
- File transfer remains disabled. HTTP/CORS and physical-device interoperability are not release-ready.

### M1 — Prove the secure direct channel
- Verify Android ↔ Chrome/Edge/Firefox browser WebRTC connectivity on real devices over a LAN with no public STUN/TURN.
- Verify identical safety numbers on both sides and test mismatched/tampered signaling.
- Harden origin validation, CSRF, rate limits, peer/session authorization, timeouts, and cleanup.
- Prove that file bytes cannot flow before both identity confirmation and host approval.

### M2 — Android ↔ browser file transfer
- Receiver-approved metadata protocol and bounded file streaming in both directions.
- Android SAF/MediaStore write path and browser download/upload path.
- Progress, cancellation, quotas, backpressure, SHA-256, and cleanup.
- Large-file and interrupted-transfer tests; resumability only after the basic protocol is correct.

### M3 — Android ↔ Android
- Native peer discovery and pairing.
- Either Android device can host.
- Same approval, identity, transfer, integrity, and progress experience.

### M4 — Connectivity fallback and polish
- Android hotspot / Wi-Fi Direct fallback with capability detection and user instructions.
- ShareMe-benchmarked browsing, QR, send/receive, transfer queue, and history UX.
- Device/OEM/browser compatibility matrix and performance testing.

### Release gates

Do not present LocalDrop as a finished privacy-focused file-transfer app until:
- Android ↔ Android and Android ↔ browser transfers work in both directions on real devices;
- LAN-only operation is proven with no external file relay or signaling/STUN/TURN dependency;
- both endpoints authenticate the same DTLS identity and fail closed on mismatch;
- receiver approval is required for each transfer;
- bounded streaming, cancellation, cleanup, and SHA-256 verification pass tests;
- large-file and interrupted-transfer behavior is tested;
- no unsupported hotspot/browser capability is advertised as universal.
