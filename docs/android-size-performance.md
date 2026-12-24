# LocalDrop measured size and optimization

## Build 49 baseline (before ABI splitting)

The downloaded GitHub Actions artifact contained one debug APK:

- APK file: **60,686,975 bytes** (about 57.9 MiB).
- APK entries after decompression: about **79.9 MB**.
- The APK carried native libraries for four ABIs: `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64`.
- The WebRTC native engine occupied about **48.2 MB uncompressed across all four architectures**.
- The React browser UI was only about **253 KB** of JavaScript plus CSS; it was not the cause of the large APK.
- DEX files totalled about 30.5 MB, primarily application/runtime/dependency bytecode. The largest individual DEX files were about 18.1 MB and 12.2 MB.

The large size is primarily the native WebRTC engine being bundled for architectures a given phone cannot use, plus the unminified debug dependency/runtime bytecode.

## Changes made

1. **ABI-specific APKs:** debug and release builds now produce separate `arm64-v8a` and `armeabi-v7a` APKs. A phone installs only its matching architecture rather than downloading all native engines. Most modern Android phones use arm64; select the arm64 artifact unless the device reports otherwise.
2. **R8 + resource shrinking for release:** release builds enable code minification and unused-resource removal. The WebRTC JNI surface has explicit keep rules. Debug builds stay unminified for troubleshooting.
3. **Browser UI remains embedded:** the browser UI is only about a quarter of a megabyte and stays bundled so the phone can serve it without a second application/server.
4. **No speculative removal of WebRTC:** removing the native engine would break the selected cross-platform peer-connection design. We will reconsider it only if a different, tested transport is chosen.

## Measurement gate

CI now assembles the ABI-specific debug and minified release variants. Compare the resulting arm64 APK sizes from the successful workflow artifact against the Build 49 baseline before claiming a percentage reduction. R8 and ABI splitting are build optimizations; physical transfer throughput and battery use still need device profiling once file transfer exists.
