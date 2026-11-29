# GoMarket

A responsive marketplace prototype for buying and selling across Georgia.

## Current features

- Responsive homepage for desktop and mobile
- Search listings by title, city, category, and description
- Browse listings by category
- Post an ad form with title, price, city, category, condition, and description
- Listing detail popup
- English, Georgian, and Russian interface labels
- Sample listings to demonstrate the experience

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Open the local URL shown by Vite, usually http://localhost:5173.

## Important prototype notes

Listings are currently stored in React state only. They reset when the page is refreshed. There is no account system, database, image upload, real messaging, moderation, or production deployment yet. These require a backend and additional setup.

## Planned next milestones

1. Connect a database and user authentication.
2. Store listing photos securely.
3. Add buyer/seller messaging.
4. Add saved listings, reporting, and moderation.
5. Prepare deployment and mobile app options.
