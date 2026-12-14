# GoMarket native mobile apps

GoMarket packages the existing React/Vite marketplace with Capacitor. Website and apps share the same UI, Supabase accounts, listings, favourites and conversations.

## Requirements
- Node.js 24 or newer.
- Android Studio and Android SDK Platform 36.
- iOS requires macOS with Xcode (iOS 16+ deployment); iOS builds cannot be produced on Windows.

## Prepare Android
```bash
npm install
npm run cap:android:prepare
npm run cap:android:open
```

## Prepare iOS (on a Mac)
```bash
npm install
npm run cap:ios:prepare
npm run cap:ios:open
```

The prepare scripts generate the platform project, branded icons/splash assets and sync the web build. Keep generated native folders in version control when platform configuration is ready.

## iOS Simulator build

GitHub Actions runs **GoMarket iOS simulator build** on macOS for relevant pull requests and pushes to `main`. It generates the Capacitor iOS project during CI, runs the app tests and web build, syncs the native project, then builds an **unsigned iOS Simulator app** with code signing disabled. The CI job intentionally does not run the custom icon/splash asset generator because this repository does not yet contain its required source PNG files; branding assets can be added as a separate, verified mobile-preparation task.

This validates that the project can be generated and compiled with Xcode. It is not a signed device IPA, does not install on a physical iPhone, and is not an App Store release. Physical-device testing, Apple signing, App Store Connect setup and publication remain separate release steps.

## Android debug APK
GitHub Actions runs **GoMarket Android debug build** for relevant pull requests and every push to `main`. Download the `gomarket-android-debug` artifact from the successful workflow run. This is a development APK, not a Play Store release.

## Native behavior
- Android hardware Back closes the top-most GoMarket screen; at the marketplace root it exits the app.
- Native status bar uses dark icons on GoMarket's light surface.
- A short branded launch splash is configured.
- Source artwork is `assets/logo.svg`; run `npm run cap:assets` after changing it.

## Notifications
Native push delivery is not enabled. It requires Firebase for Android, APNs credentials for iOS, a secure server-side sender and a user-approved device-token privacy flow. Never place provider private keys in the app or repository. Existing in-app/browser notifications remain available.

## Security
The app uses existing Vite Supabase URL and publishable-key variables. Never put a Supabase service-role key in the mobile client. Debug builds are for development only; store publication requires signing, privacy disclosures, store assets and physical-device testing.
