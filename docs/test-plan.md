# LocalDrop prototype test plan

**Purpose:** Validate the packaged Android-hosted browser UI and the current pairing/identity scaffold. The current branch adds computer-to-Android file transfer. It still requires end-to-end physical-device validation.

## Test setup

For update-install tests, use the APK signed with the persistent certificate described in [release signing](release-signing.md). Until that key is configured in GitHub Actions, the workflow intentionally does not publish an APK artifact. The first persistent-key APK requires one uninstall/reinstall migration from the earlier ephemeral-signed prototype.

- One Android phone with the latest debug APK.
- One Windows/Linux computer with a modern browser (start with Chrome/Chromium).
- Both devices connected to the same ordinary home Wi-Fi network.
- For the initial pass, avoid guest Wi-Fi, VPNs, corporate Wi-Fi, and networks with client isolation.
- No desktop installation, Vite server, account, or external signalling service is required for the normal test.

## Stage 0 — Build gate

Before installing:
- GitHub Actions browser test and production build pass.
- Android unit tests and debug APK assembly pass.
- Android build job verifies `android/app/src/main/assets/web/index.html` exists after copying the production browser bundle.
- ABI-specific APK artifact is present, signed with the persistent key, and corresponds to the latest successful workflow run. Use the `arm64` artifact on most modern phones.

## Stage 1 — Android visual and navigation check

1. Install and launch LocalDrop.
2. Confirm the sage/forest/sunshine visual system and launch reveal.
3. Confirm both **Send** and **Receive** choices are visible.
4. Confirm Send is clearly marked as coming soon (do not expect Android file sending to work).
5. Tap **Receive → Start receiving**.
6. Confirm the phone displays a local URL and six-digit pairing code. The long session UUID is internal and should not be needed for normal pairing.
7. Confirm the active session can be stopped.

**Pass:** Home screen renders without clipping, both modes are obvious, Receive starts a session, and Stop ends it.

## Stage 2 — Load the PC browser UI from the phone

1. Keep the Android receive session running.
2. On the computer, enter the exact URL shown on the phone, including the port and trailing slash if desired. Example: `http://192.168.1.25:8765/`.
3. Confirm the LocalDrop browser page loads with its sage theme, launch graphic, and **Send to phone** / **Receive from phone** choices.
4. Confirm the browser host-address field is pre-filled with the phone's URL.
5. Confirm the browser's JavaScript and CSS assets load (the page should be styled and interactive, not raw HTML).
6. Confirm the two mode choices switch the preview panel and accurately state that transfer is not yet implemented.

**Pass:** The page is served by the Android app itself. Do not run `npm run dev` or any separate web server during this stage.

### Local service diagnostics

While the session is active:
- `http://<phone-ip>:8765/` should return the HTML browser app.
- `http://<phone-ip>:8765/api/v1/health` should return JSON with `status: ok` and `webUi: embedded`.
- The page's `/assets/...` JavaScript and CSS requests should return successfully.

If the root page fails but the health endpoint responds, suspect a missing or incorrectly packaged web bundle in the installed APK. If neither responds, first check that Receive is still running and that both devices can reach one another on the LAN.

## Stage 3 — Pairing and approval scaffold

1. Open the browser page from the phone URL; the phone address should already be filled in.
2. Enter only the six-digit pairing code and select Connect.
3. Confirm Android displays a pending browser peer.
4. Approve the peer on Android.
5. Confirm the browser detects approval automatically and starts direct WebRTC negotiation. Do not re-enter the code or press a second connect button.
6. Try an incorrect six-digit code and an expired Android session; both should be rejected with clear messages.
7. Stop the Android receive session and confirm new requests can no longer pair.

**Pass:** The six-digit code is the only pairing credential users enter; approval is automatic after the Android host accepts the request; invalid codes and stopped/expired sessions fail.

## Stage 4 — WebRTC and safety-number scaffold

Only proceed if Stage 3 passes.

1. After Android approval, confirm the browser automatically completes the local offer/answer exchange. The manual Establish connection button is only a retry path.
2. Compare the eight-digit safety number shown in the browser and Android screens.
3. Enter the exact Android number in the browser and confirm the browser reports the comparison succeeded.
4. Enter an incorrect number in a fresh session and confirm the browser closes the connection.

**Important limitation:** This only tests the current browser-side comparison and Android safety-number display. The Android side does not yet participate in complete mutual confirmation, and physical-device interoperability remains an experimental gate. Do not send confidential files.

## Stage 5 — Computer-to-Android file transfer

1. Pair the Linux/Windows browser with the Android phone and verify the safety number.
2. Select a small test file in the browser and choose Send.
3. Confirm the browser first reports that the Android receiver is ready, then Android displays the offered file name and size.
4. Reject one offer and confirm the browser reports rejection without sending file bytes.
5. Offer the test file again and accept it on Android.
6. Confirm the browser reports that Android received the offer before waiting for user approval.
7. Confirm progress is visible on Android and in the browser.
8. Confirm the file appears under Downloads/LocalDrop.
9. Compare source and destination SHA-256 hashes.
10. Test a zero-byte file and a file above the 1 GiB limit.
11. Cancel a transfer or stop the Android session mid-transfer; confirm no partial file appears in Downloads.

**Pass:** An unapproved file is never written; only a complete file with a matching size and SHA-256 is published.

## Not in scope for this build

- Android-to-PC file transfer and browser-side receive approval.
- Android-to-Android discovery/transfer.
- QR scanning, native Android file categories, resume/retry, and multi-file queue management.
- Hotspot / Wi-Fi Direct fallback.
- Production security approval. Pairing/signalling still uses HTTP and permissive CORS.
- Hotspot / Wi-Fi Direct fallback.
- Production security approval. The current signalling server still uses HTTP and permissive CORS.

## Defect report template

Record:
- APK workflow run URL and installed app version.
- Android manufacturer/model and Android version.
- Computer OS and browser/version.
- Wi-Fi type (home/router, hotspot, guest network) and whether a VPN is active.
- Exact URL entered (omit session IDs and pairing codes from public reports).
- Which stage and step failed.
- Browser error text or HTTP status, plus whether `/api/v1/health` loaded.
- Screenshot of the screen/error, with pairing code and session ID hidden.
