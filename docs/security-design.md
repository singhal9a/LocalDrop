# LocalDrop security design and implementation gates

**Status: design proposal. No cryptographic transport or file transfer is implemented by this document.**

LocalDrop's core promise is local, private device-to-device transfer. The security boundary must be established before any file bytes or reusable credentials leave a device.

## Threat model

Protect against:
- Passive observers on the same Wi-Fi network.
- Active LAN attackers attempting to impersonate a host, alter pairing messages, or intercept transfers.
- Malicious web pages attempting to send requests to a nearby LocalDrop host.
- Unapproved peers attempting to enumerate, upload, download, or exhaust resources.
- Malformed filenames, oversized bodies, interrupted transfers, and partial-file confusion.

Out of scope for the first milestone:
- A compromised endpoint or operating system.
- Malware already running with access to either device.
- A user deliberately approving the wrong peer after ignoring the identity-verification prompt.
- Denial of service by a party with control of the local network; rate limits reduce abuse but cannot guarantee availability.

## Transport decision gate

### Preferred first prototype: TLS 1.3 on the Android-hosted API

1. Generate a short-lived, session-scoped certificate and private key on the Android device. Keep the private key in app-private storage and delete it when the session ends.
2. Display the certificate's SHA-256 fingerprint prominently in the Android host UI and include it in the session QR code.
3. Serve the browser UI and API from the same HTTPS origin where practical. If the browser UI remains separately hosted, use a narrowly configured origin allowlist and strict Origin validation.
4. The desktop user must verify the certificate fingerprint using the browser's certificate viewer/trust UI before proceeding past any certificate warning. The app must explain this step and must never ask the user to ignore an identity mismatch.
5. Only after successful identity verification may the browser submit the pairing code. All subsequent API and file traffic must remain on the authenticated TLS connection.

**Prototype risk:** browser certificate-warning and fingerprint-inspection UX varies across Chromium and Firefox. A successful TLS handshake with a self-signed certificate is encrypted but is not authenticated unless the user verifies the certificate identity. Browser JavaScript cannot inspect and pin the peer certificate directly. This UX must be tested on current Chrome/Chromium and Firefox on Windows and Linux before adopting this route.

### Alternative if browser certificate UX is unacceptable: WebRTC DataChannel

Use WebRTC DTLS-SRTP/DataChannel encryption for the data plane. Exchange SDP and ICE information only as signaling; display a short authentication string derived from the negotiated DTLS certificate fingerprints and the complete session transcript on both devices. Require the user to compare the strings on both screens before enabling the DataChannel. The Android implementation must use a maintained native WebRTC stack. Do not treat an unverified signaling channel as authenticated merely because WebRTC encrypts its packets.

The team must prototype both browser compatibility and Android library maintenance before choosing. Do not implement an ad-hoc encryption protocol or invent a custom TLS substitute.

## Pairing and authorization model

- Session ID: at least 128 bits of randomness; short-lived and non-secret.
- Display code: six digits for user convenience only; rate-limit attempts and expire it with the session.
- Peer ID: at least 128 bits of randomness, scoped to a browser tab/session.
- Approval: explicit action on the receiving device, showing the peer's sanitized device name.
- Capability: after approval, issue a random 256-bit opaque token scoped to one peer and session. Store only a cryptographic hash on the host, compare in constant time, and revoke on session end or peer removal.
- Do not expose a remote approval endpoint. A peer cannot approve itself.
- Bind all authorization to the authenticated transport session and peer identity. Never accept the display code as authorization for file operations.

## Transfer state machine

```text
UNPAIRED
  -> PAIRING_REQUESTED
  -> HOST_APPROVED
  -> AUTHENTICATED
  -> TRANSFER_PROPOSED
  -> RECEIVER_APPROVED
  -> STREAMING
  -> VERIFYING
  -> COMPLETE

Any state may transition to CANCELLED or FAILED.
Session expiry revokes capabilities and cancels active transfers.
```

A sender proposes one transfer at a time initially. The receiver sees the filename, size, and media type before approving. Enforce limits in the Android service, regardless of browser UI behavior.

## File handling requirements

- Stream with bounded buffers; never read an entire file into RAM.
- Use app-private temporary files on Android and browser File/Blob streams where supported.
- Generate destination names independently; sanitize display names and reject path separators, control characters, dot segments, and platform-reserved names.
- Enforce configured maximum file size, total session bytes, concurrent transfer count, and idle timeout.
- Compute SHA-256 incrementally while receiving. Compare against the sender's digest before publishing the completed file.
- Clean up partial data on cancellation, failure, expiry, and process shutdown.
- Add resumability only after single-stream transfers are correct and tested.
- Keep filenames, file contents, and content hashes out of logs by default.

## Release gates

No file-transfer UI may be enabled until all are true:

- [ ] TLS/certificate or WebRTC fingerprint identity verification works on supported desktop browsers.
- [ ] Automated tests cover invalid identity, wrong code, expired session, revoked peer, and unauthorized transfer.
- [ ] Origin validation and CSRF defenses are tested against a hostile web origin.
- [ ] Receiver approval is mandatory for every transfer.
- [ ] Upload/download paths enforce server-side limits and bounded streaming.
- [ ] SHA-256 mismatch, cancellation, disconnect, and partial-file cleanup are tested.
- [ ] Android build succeeds and interoperability is tested on a physical phone with Windows and Linux browsers.
- [ ] Security review confirms no file bytes or reusable credentials travel over unauthenticated HTTP.

