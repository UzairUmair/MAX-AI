# Release signing

Current qualification: DEVELOPMENT_BUILD. A successful release build is not evidence of a signed or device-qualified public release.

No production private key has been generated. Do not commit keystores, passwords or credential files. The Android ignore rules exclude `*.jks` and `*.keystore`; store permanent signing material outside the repository regardless.

## User-owned key creation

When ready, the release owner can run JDK `keytool -genkeypair` interactively with an explicitly chosen external keystore path, alias, RSA key size of at least 2048 bits, and an appropriate validity period. Let keytool prompt for passwords instead of placing passwords in shell history. Keep an encrypted offline backup and record the alias separately from the passwords. Losing an upload key and losing a self-managed app-signing key have different recovery consequences.

## Build configuration

Supply these environment variables through a private local session or CI secret store:

- `MAX_SIGNING_STORE_FILE`: absolute path to the private upload/signing keystore outside the repository.
- `MAX_SIGNING_STORE_PASSWORD`
- `MAX_SIGNING_KEY_ALIAS`
- `MAX_SIGNING_KEY_PASSWORD`

Never print the environment or enable shell tracing around these values. The optional Gradle signing configuration should fail when only part of this group is supplied. Without this group, release output remains unsigned.

Use `-PmaxVersionCode=<monotonically increasing integer>` and `-PmaxVersionName=<release name>` when preparing an actual release. An application ID change creates a different Android application; do not change it merely to work around an existing signing mismatch.

## Verification and Play upload

After building, verify the APK certificate with Android SDK `apksigner verify --print-certs` and verify the AAB signature with JDK `jarsigner -verify`. Compare the signing certificate fingerprint against the release owner's recorded expected certificate, not merely against another newly generated file.

For Google Play, configure Play App Signing in the intended developer account, use the intended upload key, then upload the signed AAB to internal testing first. Review the generated device-specific APKs and complete the device/provider test plan before progressing to wider tracks. Do not upload the unsigned development artifact as a public release.

Official references: [Android app signing](https://developer.android.com/studio/publish/app-signing), [Prepare a release](https://developer.android.com/studio/publish/preparing).
