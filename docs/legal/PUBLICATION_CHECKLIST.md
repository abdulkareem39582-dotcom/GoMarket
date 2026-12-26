# GoMarket legal publication checklist

These drafts are intentionally not linked from the live site. Do not publish them or represent them as legally approved until every item below is completed.

- [ ] Confirm the operator's full legal name, legal form, registration details, and registered address.
- [ ] Confirm the privacy contact mailbox and a process for handling data-subject requests.
- [x] Verified on 2026-12-19: both Supabase projects report `ap-northeast-1` (Tokyo, Japan). The current production Vercel deployment reports serverless function region `iad1` (Washington, D.C. area). This identifies the deployment's function region, not every Vercel processing or storage location; confirm the applicable Vercel data-processing disclosures before publication.
- [ ] Verify Vercel hosting/logging, Cloudflare Turnstile processing, provider subprocessors, and international-transfer safeguards.
- [ ] Document actual retention/deletion periods for accounts, listings, photos, messages, reports, moderation/audit logs, support tickets, seller-verification documents, backups, and provider logs.
- [ ] Confirm whether cookies, local storage, analytics, crash reporting, or other tracking technologies are used and add any required notice/consent controls.
- [ ] Verify the listing-view session identifier, listing-view retention/deletion, and seller-visible aggregate counts; document the use of browser local/session storage for preferences, saved searches, chat themes, hidden conversations, and authentication persistence.
- [ ] Confirm age/eligibility policy and the handling of requests from minors.
- [ ] Confirm prohibited-listing categories and moderation/appeal process.
- [ ] Confirm the transaction/payment model and make sure the terms accurately describe whether GoMarket ever processes payments.
- [ ] Have Georgian counsel review privacy rights, supervisory-authority contact, consumer protections, liability, governing law, disputes, and language requirements.
- [ ] Translate and professionally review the final notices in English, Georgian, and Russian.
- [ ] Add accessible footer links and require users to acknowledge updated terms where legally appropriate.
- [ ] Record the approved effective date and version; keep prior versions available as required.

## Implementation facts checked for this draft

- The application uses Supabase for authentication, database queries, and file storage.
- The application uses Cloudflare Turnstile through the authentication flow.
- The website is deployed on Vercel.
- The application includes profiles, listings and photos, favourites, saved searches, chat messages and attachments, support tickets, reports, seller verification, and moderation. Listing views store a random browser-session visitor key with the listing ID and timestamp; sellers can read view counts for their own listings, not the visitor key. The app uses local storage for language/accessibility preferences, saved searches, chat themes, and hidden conversations, and session storage for listing-view session identity and a temporary welcome-dialog preference. Supabase auth uses browser storage for persisted sessions under the configured client defaults. Optional first-party last-active tracking is disabled in both connected environments; the `user_activity` table and `record_user_activity` function are absent. Do not describe last-active tracking as an active feature unless a future approved deployment enables and verifies it.
- The application currently displays a safety notice on listing details and a Help Center guide.

This inventory is based on the current repository implementation and must be rechecked before publication. It is not a complete legal data map.


## Verified infrastructure locations (checked 2026-12-19)

- Supabase staging and production projects both report region `ap-northeast-1` (Tokyo, Japan).
- The currently assigned Vercel production deployment is READY and reports serverless function region `iad1` (Washington, D.C. area).
- These are distinct service locations. Do not describe the Supabase database/storage region as the location of all website processing, and do not infer all Vercel data residency from the function region alone.


### Listing-view retention check (2026-12-19)

Read-only checks against staging and production confirm the same `listing_views` schema, unique per-visitor/listing index, and RLS policies: anonymous/authenticated visitors may insert a view for an active listing they do not own; only the listing owner can SELECT rows for their own listing. The scheduled `pg_cron` jobs in both environments contain no listing-view cleanup job. Therefore no automatic listing-view retention period has been verified. The operator must decide and implement a retention/deletion policy, then update the Privacy Policy before publication.
