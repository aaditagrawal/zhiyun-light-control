# Build Lighttime for Android

The Android package is `dev.lighttime.android`. This checkout starts from the
last complete app source, `0.3.0-preview.12` (15), with the current Expo 58
dependency lock. It includes the standalone compression settings and the
offline viewer’s shadow and transform optimizations.

Standalone 0.4.3 (19) used the 0.4.2 APK as input. The source for the later
four-tab interface, simulator and scene player was absent from that checkout.
This build needs no earlier APK and does not reproduce the full 0.4.3 binary.
Keep the version distinction when testing. Do not downgrade an existing install.

## Prerequisites

Use Bun 1.4.3, Node 24.3 or newer in the 24.x line, uv, JDK 17 and the Android
SDK command-line tools. Set `JAVA_HOME` and `ANDROID_HOME` and put their tools
on your PATH. Install the SDK packages and accept the Android SDK licenses.

```sh
sdkmanager --licenses
sdkmanager 'platform-tools' 'platforms;android-37.0' 'build-tools;37.0.0' \
  'ndk;27.1.12297006' 'cmake;3.30.5'
```

Review the [General Sans license](../apps/android/assets/fonts/GeneralSans-FFL.txt)
before fetching assets. The first build downloads the original static faces
from Fontshare and verifies their SHA-256 hashes. No font files or signing
keys are stored in Git. See [manual font preparation](../apps/android/assets/fonts/README.md).

## Build from a clean checkout

Run from the repository root. The app uses the SDK from this checkout. The viewer build
bundles Three.js and the checked-in G60 model into one offline HTML asset.

```sh
cd packages/sdk
bun install --frozen-lockfile
bun run build
cd ../../scripts/model-g60
bun install --frozen-lockfile
bun test
bun run verify
cd ../../apps/android
bun install --frozen-lockfile
bun test
bun run typecheck
bun run export:android --max-workers 2
bun run prebuild
cd android
./gradlew :app:assembleDebug --no-daemon --max-workers=2 \
  -PreactNativeArchitectures=arm64-v8a,x86_64
```

The APK is under `apps/android/android/app/build/outputs/apk/debug/`. For
development on your own test phone, run `bun run android` from `apps/android`
with USB debugging enabled. This starts Metro and installs a development
build. Rerun prebuild and rebuild the app after changing native plugins,
font licenses or the bundled viewer.

## Standalone builds

For a local build with the JavaScript bundle embedded, run the same Gradle
command with `:app:assembleRelease` instead of `:app:assembleDebug`. Inspect
`app/build/outputs/apk/release/`. The packaging plugin enables compression
of native libraries and the Hermes bundle and keeps R8 minification enabled.

Expo’s generated release configuration can use a development key. For a
distributable update, supply the original signing key outside the repository,
configure the generated release signing block with private Gradle properties,
and verify the signing certificate with `apksigner verify --print-certs`.
Never publish a debug-signed build. Update both the app manifest and package
version, choose a version code higher than 19, and test installation over the
previous release, Bluetooth readback and scene restoration on real hardware.
