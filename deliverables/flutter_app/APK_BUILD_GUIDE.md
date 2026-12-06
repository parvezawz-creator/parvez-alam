# Building the MALAMAL 365 Android APK

## Option A: Instant Install on Android (WebAPK / PWA)
Open the live MALAMAL 365 URL in Android Chrome and tap **"Install App"** in the header or lobby. Android installs it as a standalone native-style WebAPK app with home screen icon and offline caching.

## Option B: Compile Signed Release `.apk` from This Source Kit
1. Install Flutter SDK (3.24+) and Android Studio (SDK 35).
2. Extract this downloaded archive and open a terminal inside `flutter_app/`.
3. Fetch packages and build the release APK:
   ```bash
   flutter pub get
   flutter build apk --release
   ```
4. Output binary path:
   `build/app/outputs/flutter-apk/app-release.apk`
