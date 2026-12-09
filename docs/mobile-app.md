# GoMarket native mobile apps

GoMarket uses Capacitor to package the existing React/Vite marketplace as native Android and iOS apps. The website and mobile apps share the same React interface, Supabase project, accounts, listings, favourites, and conversations.

## Prerequisites

- Node.js 24 or newer.
- Android: Android Studio 2026.1.4 or newer and Android SDK Platform 36.
- iOS: macOS with Xcode 27 or newer (iOS 16+ deployment). iOS builds cannot be produced on Windows.

## Create the native projects (once per checkout)

Install dependencies and prepare the Android project, including generated app icons and launch screens:

```bash
npm install
npm run cap:android:add
npm run cap:android:prepare
npm run cap:android:open
```

For iOS, run these commands on a Mac (the prepare command generates iOS icons and launch screens too):

```bash
npm install
npm run cap:ios:add
npm run cap:ios:prepare
npm run cap:ios:open
```

The first `cap:add` command generates the platform project. Keep the generated `android/` and `ios/` directories in version control so the native projects, signing configuration, and platform-specific settings can be maintained with the app.

## Build an Android debug APK with GitHub Actions

After this workflow has been merged into the default branch, open **Actions → GoMarket Android debug build → Run workflow**. When the workflow completes, download the `gomarket-android-debug` artifact. It contains a development APK for installing on an Android test device; it is not a Play Store release.

## Native navigation and system UI

- Android hardware Back closes the top-most open GoMarket screen in a predictable order; at the marketplace root it exits the app.
- The native status bar uses dark icons on GoMarket's light surface.
- Capacitor's launch splash is configured for a short branded launch and is hidden automatically by the native plugin.
- The source artwork lives in `assets/logo.svg`. `npm run cap:assets` generates Android, iOS and PWA icon/splash assets. Run it after creating platform folders and again whenever the logo changes.

## Push notifications

Push delivery is intentionally not enabled yet. It needs a Firebase project for Android, Apple Push Notification service credentials for iOS, a secure server-side sender, and a user-approved device-token registration/privacy flow. Do not put Firebase service-account keys or APNs private keys in the client app or repository. The existing in-app and browser notifications remain available until those credentials and backend pieces are configured.

## Everyday development

After changing React code, run:

```bash
npm run cap:sync
```

Then run the app from Android Studio or Xcode on an emulator or connected device. The sync command creates a fresh Vite production build and copies it into the native projects.

## Configuration and identity

- Application ID: `com.gomarket.georgia`
- Display name: `GoMarket`
- Web asset directory: `dist`
- The native app loads the locally bundled web build. Marketplace data, sign-in, photos, and messaging still require an internet connection and use the existing Supabase backend.
- Keep Supabase URL and publishable key in the existing Vite environment variables. Never add a service-role key to the mobile client.

## Release checklist

A debug build is for development only. Before publishing, configure the Android signing key and iOS signing team/provisioning profile, create store screenshots and privacy disclosures, and test on physical devices. App Store / Play Store submission and signing credentials are intentionally not configured in this repository.

