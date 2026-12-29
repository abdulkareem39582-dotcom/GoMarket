# GoMarket privacy data inventory — 30 December 2026

**Status:** source-derived engineering inventory for legal/product review. This is not a Privacy Policy, legal advice, or a complete data-processing register. It must not be published as a user-facing policy.

**Reviewed source revision:** `672f2e44a0b83dbb9e438aa3c57ab834422ee90d` on `fix/batumi-mvp-rc-20261228`.

## 1. Data flows evidenced in the reviewed application

| Area | Data evidenced in source/schema | Purpose visible in product | Notes / verification needed |
|---|---|---|---|
| Account and authentication | Email, password submitted to Supabase Auth, sign-up display-name metadata, CAPTCHA token; password-reset flow | Account creation, sign-in and recovery | Password is sent to Supabase Auth; the reviewed frontend does not write it to the public profile table. Confirm Auth retention, logs, confirmation and deletion behavior with the deployed project. |
| Public profile | Display name, avatar URL, bio, location, created timestamp, email/phone/identity verification flags | Seller profile and trust indicators | Profile schema includes verification flags. Do not describe a flag as proof of a specific verification method unless the operational process is confirmed. |
| Contact details | Schema has `user_contact_details.phone`, `whatsapp`, and `contact_email` | Potential seller contact channels | No write/read path for this table was found in the reviewed App, SellerProfile, Messages, or Auth files. Confirm whether an RPC, Edge Function, admin tool, or other client writes/reads it before describing it as active collection. |
| Listings | Owner ID, title, price/currency, city, category, condition, description, category-specific JSON details, photo URLs, status and timestamps | Public classified ads and seller management | Listing content and listing photos are intended to be public while a listing is public. The schema has a 30-day default expiry; the live retention/deletion behavior must be verified separately. |
| Listing photos | Images uploaded to the `listing-photos` bucket; frontend obtains public URLs | Photos displayed in public ads | The frontend calls `getPublicUrl`. Confirm bucket visibility, CDN behavior, removal, backup retention and cache invalidation in the live Storage project. |
| Conversations and messages | Buyer/seller/listing IDs, message body, sender ID, timestamps, read timestamp, reply reference | Buyer/seller communication | Message body length is constrained in the schema. Confirm retention/deletion policy, legal holds, moderation access and backup retention. |
| Chat attachments | Images in `chat-photos`; audio in `chat-audio`; message rows contain storage paths | Private conversation attachments and voice messages | Frontend obtains short-lived signed URLs for images and downloads audio through Storage authorization. Verify bucket policies, expiry, cleanup and backup behavior in the deployed project. |
| Favorites and blocks | User ID, listing ID; blocker and blocked user IDs; timestamps | Saved ads and user safety controls | These records link account identities to marketplace behavior. |
| Listing views | Listing ID, a browser-generated UUID visitor key stored in sessionStorage, timestamp | Count listing views and avoid duplicate counts in a browser session | This is a pseudonymous browser/session identifier. The reviewed code does not use browser geolocation. Confirm whether platform/server logs add IP or device data. |
| Reviews | Reviewer/seller/listing/conversation IDs, rating, comment and timestamp | Seller reputation | Comments may contain personal information if users choose to include it. |
| Listing and user reports | Reporter/target/listing/conversation IDs, reason, free-text details, status and timestamp | Abuse reports and moderation | Report text can contain sensitive or third-party information. |
| Support tickets | Account user ID, email, subject, category, message, status, admin reply and timestamps | In-app customer support | The frontend submits and displays tickets for the signed-in account. Support messages are free text and may contain personal data. |
| Identity verification | Document type (passport, national ID or residence permit), private storage path, user ID, submission/review timestamps, reviewer and admin note | Optional seller identity verification | High-sensitivity government identity documents are uploaded to `seller-verification`; admin UI creates a 60-second signed URL to view a document. Verify bucket privacy, authorized reviewer roles, deletion schedule, access logging and backup retention before launch. Consider disabling this feature until those controls and disclosures are approved. |
| Moderation and audit | Moderation status/reason, target and admin IDs, operation/event records, report and evidence access audit events | Account enforcement, trust/safety and accountability | Admin notes and evidence access may expose sensitive user content. Confirm audit-log retention and least-privilege access. |
| Notifications | User ID, type, title, body, related listing ID, created/read timestamps | In-app notification center | The reviewed browser code requests notification permission. No Web Push subscription flow was identified in the reviewed files; confirm native/mobile notification behavior separately. |
| Local browser storage | Language, accessibility preferences, welcome-dismissed flag in localStorage; listing-view UUID in sessionStorage | Remember UI preferences and deduplicate view counts | These keys are visible in `src/App.jsx`. No third-party analytics SDK or analytics beacon was found in the reviewed App source; this is not proof that hosting/provider logs or other integrations do not collect telemetry. |
| CAPTCHA / bot protection | Cloudflare Turnstile challenge and token | Reduce automated sign-up/sign-in abuse | Auth source loads the Turnstile script from Cloudflare and passes its token to Supabase Auth. Confirm provider terms, region, cookies/storage and applicable disclosures. |
| Hosting and backend | Frontend hosted on Vercel; database, Auth, Realtime and Storage use Supabase; Turnstile uses Cloudflare | Operate the service | Confirm the actual project regions, subprocessors, support access, cross-border transfers, log retention and contractual terms. Do not infer data residency from the frontend code. |

## 2. Important engineering observations

1. The public support page added in this release is a static help/contact page. It links to the existing support email and does not collect a form submission itself.
2. The authenticated support center stores support-ticket messages and the account email in `support_tickets`.
3. The seller-verification flow is materially more sensitive than ordinary marketplace profile data. The schema explicitly allows passport, national ID and residence-permit document types.
4. Public listing photos and private chat/identity documents have different access expectations. Storage bucket policies must be checked in the live project; the schema-only baseline does not establish bucket visibility or object-retention behavior.
5. Listing view tracking uses a UUID in sessionStorage. The code reviewed did not call `navigator.geolocation`.
6. The service worker caches the app shell and explicitly avoids caching cross-origin Supabase requests and user content. Hosting/CDN logs and browser/provider behavior remain separate matters.
7. The reviewed source/schema does not establish a complete account deletion workflow, data export workflow, retention schedule, or backup-erasure process.

## 3. Decisions required before publishing a Privacy Policy

- Identify the legal entity/operator, registered address and a monitored privacy contact.
- Confirm the actual data-controller/processor roles and current Supabase, Vercel and Cloudflare contractual terms.
- Confirm backend region(s), international transfer mechanism and subprocessor list.
- Decide whether seller identity verification is in MVP. If retained, document lawful basis, necessity, access restrictions, deletion/retention period, breach handling and user rights. If not ready, disable the upload/review feature before public launch.
- Define retention periods for accounts, public ads, expired/deleted listing photos, messages and attachments, reports, support tickets, verification documents, moderation records, audit logs and backups.
- Define how account closure/deletion affects messages, reports, legal holds, moderation records, backups and other users' conversation history.
- Confirm whether contact-detail fields are active, who can see them, and whether phone/WhatsApp/email are displayed publicly.
- Confirm CAPTCHA disclosures and whether any additional cookies, analytics, crash reporting, payment or push-notification providers are enabled outside the reviewed files.
- Document the actual user rights request channel and operational process, including response ownership and deadlines.

## 4. Decisions required before publishing Terms of Service

- Confirm the operator and governing law/jurisdiction with qualified Georgian counsel.
- Define prohibited goods/services, user eligibility and age rules, listing rules, seller/buyer responsibilities and complaint handling.
- Clarify that GoMarket is a marketplace/intermediary or define any additional role accurately; do not promise payment protection, escrow, identity assurance or transaction guarantees unless those services actually exist.
- Define moderation rights, notice/appeal process, account suspension/termination and handling of illegal or unsafe listings.
- Define intellectual-property/licence terms for user-uploaded listing photos and text.
- Confirm dispute handling, liability limits, service availability and changes/termination terms.
- Ensure the published Terms and Privacy Policy are consistent with actual product behavior and Georgian law.

## 5. Release gate

**Do not publish placeholder or invented legal terms.** The current production site previously returned 404 for `/privacy` and `/terms`. Those routes remain a launch blocker until the operator supplies/approves accurate policy content and the content is reviewed by qualified Georgian counsel.

This inventory is limited to source/schema review at the stated commit. It does not verify live database contents, Storage bucket policies, provider configuration, legal compliance, runtime network traffic, or actual deletion/retention behavior.
