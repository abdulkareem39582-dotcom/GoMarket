# GoMarket

A multilingual marketplace for buying and selling across Georgia, built with React, Vite, and Supabase.

## Features

- Responsive marketplace layout for desktop, tablet, and mobile
- English, Georgian, and Russian interface selector
- Search listings and browse by category
- Supabase email sign-up, login, session restore, and logout
- Public active listings stored in PostgreSQL
- Authenticated listing creation
- Upload and browse up to 5 JPG, PNG, or WebP photos per listing (5 MB each)
- Buyer-to-seller conversations and live message updates through Supabase Realtime

## Requirements

- Node.js 20.19+ or 22.12+
- A Supabase project with the GoMarket schema applied

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and add your Supabase project URL and publishable key:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

3. In Supabase Dashboard → SQL Editor, run `supabase/schema.sql`.

4. In Supabase Dashboard → Authentication → URL Configuration, add these Redirect URLs:
   - `http://localhost:5173/**`
   - Your deployed website URL (when available)

5. Start the development server:

   ```bash
   npm run dev
   ```

Open the local URL shown by Vite, usually http://localhost:5173.

## Build

```bash
npm run build
```

A GitHub Actions workflow also runs the production build for pushes and pull requests to `main`.

## Supabase notes

- The browser uses only the Supabase publishable key. Never put a service-role key in frontend code.
- Row Level Security policies in `supabase/schema.sql` protect profiles, listings, conversations, messages, and photo uploads.
- The `listing-photos` bucket is public for image display; uploads are restricted to each authenticated user's own folder.
- Email confirmation behavior depends on the Supabase Auth email-confirmation setting.
- Demo sample listings remain visible alongside real listings until the demo data is removed.
