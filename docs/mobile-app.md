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

## Android debug APK
GitHub Actions runs **GoMarket Android debug build** for relevant pull requests and every push to `main`. Download the `gomarket-android-debug` artifact from the successful workflow run. The artifact is a development APK, not a Play Store release. This is a development APK, not a Play Store release.

## Native behavior
- Android hardware Back closes the top-most GoMarket screen; at the marketplace root it exits the app.
- Native status bar uses dark icons on GoMarket's light surface.
- A short branded launch splash is configured.
- Source artwork is `assets/logo.svg`; run `npm run cap:assets` after changing it.

## Notifications
Native push delivery is not enabled. It requires Firebase for Android, APNs credentials for iOS, a secure server-side sender and a user-approved device-token privacy flow. Never place provider private keys in the app or repository. Existing in-app/browser notifications remain available.

## Security
The app uses existing Vite Supabase URL and publishable-key variables. Never put a Supabase service-role key in the mobile client. Debug builds are for development only; store publication requires signing, privacy disclosures, store assets and physical-device testing.
