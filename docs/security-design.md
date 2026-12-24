# LocalDrop security design and implementation gates

**Status: WebRTC DataChannel is selected and initial browser/Android signalling scaffolds exist. End-to-end DTLS identity verification has not been validated on real devices, and no file transfer is implemented. This prototype is not approved for confidential use.**

LocalDrop's full product scope and UI acceptance criteria are defined in [product requirements](product-requirements.md). Its core promise is local, private device-to-device transfer. The security boundary must be established before any file bytes or reusable credentials leave a device.

## Threat model

Protect against:
- Passive observers on the same Wi-Fi network.
- Active LAN attackers attempting to impersonate a host, alter signaling, or intercept transfers.
- Malicious web pages attempting to send requests to a nearby LocalDrop host.
- Unapproved peers attempting to enumerate, upload, download, or exhaust resources.
- Malformed filenames, oversized bodies, interrupted transfers, and partial-file confusion.

Out of scope for the first milestone:
- A compromised endpoint or operating system.
- Malware already running with access to either device.
- A user deliberately approving a peer despite a mismatched safety number or ignoring the identity-verification prompt.
- Denial of service by a party with control of the local network.

## Transport decision: WebRTC DataChannel prototype

The selected prototype uses browser-native WebRTC DataChannels and a maintained Android native WebRTC implementation. WebRTC uses DTLS for DataChannel encryption. However, signaling is not inherently authenticated; an active attacker could establish two separate encrypted connections unless the endpoints authenticate the negotiated DTLS identities.

### Safety-number authentication

1. The initiator creates a random 128-bit session nonce. Both peers have role-bound peer IDs.
2. Peers exchange SDP offer/answer and ICE candidates over local signaling. This signaling carries no file bytes and no reusable transfer capability.
3. Each endpoint extracts the unique SHA-256 DTLS fingerprint from the offer and answer SDP. If either SDP contains zero or multiple distinct fingerprints, fail closed.
4. Both endpoints derive an eight-digit safety number from the same versioned canonical transcript: session nonce, initiator peer ID + offer fingerprint, responder peer ID + answer fingerprint.
5. Display the number on both devices. Users must compare all eight digits using a trusted side channel or by viewing both screens together. Either side can reject. A mismatch, timeout, or rejection closes the peer connection.
6. Only after both endpoints confirm the match may the app authorize DataChannel application traffic. The host still approves the peer, and the receiver approves every incoming transfer.

A signaling attacker that substitutes DTLS identities creates different fingerprints on the two legs, so the safety numbers should differ. The eight-digit value is a manual authentication check, not a password or bearer token. The implementation must use identical canonical transcript logic on Android and web; do not hand-roll DTLS or SDP.

### LAN-only ICE

The first prototype must not configure public STUN/TURN services or relay traffic through a third party. Test host-candidate connectivity on supported Chrome/Chromium and Firefox browsers and Android devices. Browser mDNS host candidates, VPNs, IPv4/IPv6, and Wi-Fi client isolation may affect connectivity. Do not silently enable cloud relay as a fallback.

### Why not self-signed HTTPS pinning?

Browser JavaScript cannot inspect and pin the server's TLS certificate. Asking users to ignore browser certificate warnings is not a sound trust bootstrap. Do not ship that workaround.

## Pairing and authorization model

- Session ID: at least 128 bits of randomness; short-lived and non-secret.
- Session nonce: at least 128 bits of randomness, bound into the safety-number transcript.
- Display code: six digits for rendezvous only; rate-limit attempts and expire it with the session.
- Peer ID: at least 128 bits of randomness, scoped to a peer/session.
- Approval: explicit action on the receiving device, showing the peer's sanitized device name.
- Capability: after approval, issue a random 256-bit opaque token scoped to one peer and session. Store only a cryptographic hash on the host, compare in constant time, and revoke on session end or peer removal.
- Never expose a remote approval endpoint. A peer cannot approve itself.
- Do not authorize file operations based on the display code or safety number.

## Transfer state machine

```text
UNPAIRED
  -> SIGNALING
  -> IDENTITY_COMPARISON
  -> PEER_APPROVED
  -> TRANSFER_PROPOSED
  -> RECEIVER_APPROVED
  -> STREAMING
  -> VERIFYING
  -> COMPLETE

Any state may transition to CANCELLED or FAILED.
Session expiry revokes capabilities and closes peer connections.
```

## File handling requirements

- Stream with bounded chunks and DataChannel backpressure; never read an entire file into RAM.
- Use app-private temporary files on Android and browser File/Blob streams where supported.
- Generate destination names independently; sanitize display names and reject path separators, control characters, dot segments, and platform-reserved names.
- Enforce per-file, per-session, concurrent-transfer, and idle-time limits on the receiver.
- Compute SHA-256 incrementally while receiving. Compare with the sender's digest before publishing the completed file.
- Clean up partial data on cancellation, failure, expiry, and process shutdown.
- Add resumability only after single-stream transfers are correct and tested.
- Keep filenames, file contents, and content hashes out of logs by default.

## Release gates

No file-transfer UI may be enabled until all are true:

- [ ] Maintained Android WebRTC library selected, version and license reviewed.
- [ ] Browser-to-Android and Android-to-browser DataChannels connect over LAN without public STUN/TURN.
- [ ] Android and browser derive identical safety numbers for the same offer/answer transcript.
- [ ] MITM/tampered-SDP test produces different safety numbers; mismatch blocks the channel.
- [ ] Chrome/Chromium and Firefox on Windows/Linux pass physical-device interoperability tests.
- [ ] Origin validation and CSRF protections are tested against a hostile web origin.
- [ ] Receiver approval is mandatory for every transfer.
- [ ] DataChannel backpressure, bounded chunks, quotas, cancellation, disconnect, and cleanup are tested.
- [ ] SHA-256 mismatch prevents completion.
- [ ] Security review confirms no file bytes or reusable credentials travel over unauthenticated HTTP signaling.

See [ADR 0001](adr/0001-webrtc-safety-number.md) for the decision record and [protocol](protocol.md) for the current development API.
