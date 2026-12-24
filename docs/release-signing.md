# Stable Android update signing

LocalDrop keeps the Android package identity fixed at `app.localdrop`. Do not change `applicationId` when changing the display name, logo, or product branding.

## Why this is necessary

Earlier GitHub Actions debug APKs used the runner's automatically generated Android debug certificate. GitHub runners are ephemeral, so a later build can be signed with a different certificate. Android blocks an in-place update when the installed package has a different signing certificate, even when the package ID matches.

A single long-lived signing key is now supported by Gradle and CI. Once configured, every CI APK uses the same certificate and a monotonically increasing `versionCode` based on the GitHub Actions workflow run number.

## One-time key generated for this repository

A PKCS#12 upload keystore has been generated outside the repository. It must remain private and must never be committed to Git.

- File: `localdrop-distribution.p12`
- Alias: `localdrop-release`
- SHA-256 certificate fingerprint: `07:CA:BE:EB:F7:2F:DA:77:A2:4D:17:68:35:FD:40:FB:0B:89:28:08:32:0E:03:F7:E9:D9:84:62:03:17:9E:6C`
- Store password and key password: the same value in the separately supplied password file.

Keep a secure offline backup of this keystore and its password. If the keystore is lost, future direct APK updates signed with the new key will not update installations signed with this key.

## Configure GitHub repository secrets once

1. Download the keystore file supplied with the LocalDrop setup instructions.
2. On a trusted Linux machine, open a terminal in the download folder and run:

   ```bash
   base64 -w0 localdrop-distribution.p12
   ```

3. Copy the complete output. In GitHub open **LocalDrop → Settings → Secrets and variables → Actions → New repository secret**.
4. Add these four repository secrets:

   | Secret name | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | The complete base64 output from step 2 |
   | `ANDROID_SIGNING_STORE_PASSWORD` | The password in the supplied password file |
   | `ANDROID_SIGNING_KEY_ALIAS` | `localdrop-release` |
   | `ANDROID_SIGNING_KEY_PASSWORD` | The same password as the store password |

5. Do not add the keystore or its password to the repository, issue tracker, or pull-request comments.

After these secrets exist, GitHub Actions signs the arm64 and 32-bit ARM debug APKs with this same key. Without the secrets, CI can still compile/test, but it intentionally does not upload an installable APK artifact.

## One-time installation migration

The previously distributed debug builds were not signed with this persistent key. Android will reject an update from those builds because the certificates differ.

**Before installing the first APK signed with this stable key, uninstall the existing LocalDrop app once.** This removes app-local data. After that one-time migration, subsequent builds from this workflow will install as updates, provided the package ID and signing key remain unchanged.

## Version numbers

- `applicationId` remains `app.localdrop`.
- CI sets `versionCode` to `github.run_number`, which increases on each run of this workflow.
- CI sets a visible version name in the `0.2.x` series.
- Never reset the workflow or manually lower the version code for an APK intended to update an existing installation.

## Release build and Play distribution

Release variants enable R8 code shrinking and resource shrinking. The current CI also builds the release variant as a validation gate. A future Play Store release should use a deliberate Play App Signing / upload-key process; do not reuse a public debug key or commit a private signing key.
