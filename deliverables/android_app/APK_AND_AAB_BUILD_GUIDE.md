# MALAMAL 365 Native Android Studio Project — APK & AAB Build Guide

## Project Details
- **Application ID**: `com.malamal365.app`
- **Min SDK**: `26` (Android 8.0 Oreo and newer)
- **Target SDK**: `34` (Android 14)
- **Version**: `1.0.0` (`versionCode = 1`)
- **Release Keystore**: `malamal365-release.jks` (`alias = malamal365`)

## Build Signed APK & AAB via Command Line
From `deliverables/android_app/`:

```bash
./gradlew assembleRelease
./gradlew bundleRelease
```

## Output Files
- Signed APK: `app/build/outputs/apk/release/app-release.apk` (also in `release/app-release.apk`)
- Signed AAB: `app/build/outputs/bundle/release/app-release.aab` (also in `release/app-release.aab`)

## Installing & Sharing Across Phones
1. Send `app-release.apk` via WhatsApp, Telegram, Bluetooth, or Google Drive.
2. Open the APK on any Android 8.0+ smartphone and allow **Install unknown apps** if prompted.
3. Inside the app, tap **Share APK** at any time to share the installed APK file directly from your phone!
