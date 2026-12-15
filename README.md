# GoMarket

GoMarket is a multilingual classifieds marketplace for buying and selling across Georgia. It is built with React, Vite, Supabase, and Capacitor, with Batumi as the initial local market.

## Live website

- Production: https://go-market-one.vercel.app/

## Features

- Responsive marketplace experience for desktop, tablet, and mobile
- English, Georgian, and Russian interface
- Browse categories and search active public listings across the full result set
- Shareable search URLs with browser Back/Forward support
- Category-specific filters for Real Estate, Vehicles, and Jobs
- Listing creation with up to 5 JPG, PNG, or WebP photos (5 MB each)
- Supabase email authentication and account profiles
- Buyer-to-seller conversations with live message updates
- Saved listings and account-synced saved searches
- In-app notifications for relevant listing activity and matching saved searches
- Seller Center / My Ads tools, including listing management and performance insights
- Android debug APK and unsigned iOS Simulator build workflows for development/testing

Some features depend on the corresponding Supabase migrations and project configuration being applied.

## Technology

- React 19 and Vite
- Supabase Auth, PostgreSQL, Storage, Row Level Security, and Realtime
- Capacitor for Android and iOS packaging
- Vercel for web hosting
- GitHub Actions for tests, builds, dependency auditing, and Android debug APKs

## Requirements

Use Node.js 24 or newer, matching the `engines` requirement in `package.json`.

You also need a Supabase project with the GoMarket database schema and migrations applied.

## Local setup

1. Clone the repository and install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and configure the Supabase project URL and publishable key:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

3. Configure the Supabase project:
   - Apply the base schema and the SQL migrations in `supabase/` in chronological order.
   - Configure Authentication → URL Configuration with your local and deployed redirect URLs.
   - Configure email confirmation and CAPTCHA according to your deployment's authentication settings.
   - Ensure the `listing-photos` Storage bucket and its access policies are configured.

4. Start the development server:

   ```bash
   npm run dev
   ```

Open the local URL shown by Vite, usually http://localhost:5173.

## Useful commands

```bash
npm test
npm run build
npm run cap:sync
```

For Android development, use the repository's GitHub Actions Android debug build workflow or open the Capacitor Android project after syncing. Debug APKs are for development/testing and are not signed Play Store releases.

## Security notes

- The browser must use only the Supabase publishable key. Never put a service-role key in frontend code.
- Keep Row Level Security enabled and apply the repository's policies/migrations for the relevant tables and Storage buckets.
- Do not expose service-role credentials in Vite environment variables (anything prefixed with `VITE_` is bundled for the browser).
- Keep production and staging Supabase projects separate when validating database or Storage security changes.

## Project status

GoMarket is actively developed. Check the merged pull requests and GitHub Actions workflows for the latest implemented features and validation status.
