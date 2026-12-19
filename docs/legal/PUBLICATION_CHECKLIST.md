# GoMarket legal publication checklist

These drafts are intentionally not linked from the live site. Do not publish them or represent them as legally approved until every item below is completed.

- [ ] Confirm the operator's full legal name, legal form, registration details, and registered address.
- [ ] Confirm the privacy contact mailbox and a process for handling data-subject requests.
- [x] Verified on 2026-12-19: both Supabase projects report `ap-northeast-1` (Tokyo, Japan). The production Vercel preview deployment reports runtime region `iad1`; confirm the production runtime and Vercel data-processing disclosures before publication.\n- [ ] Verify Vercel hosting/logging, Cloudflare Turnstile processing, provider subprocessors, and international-transfer safeguards.
- [ ] Document actual retention/deletion periods for accounts, listings, photos, messages, reports, moderation/audit logs, support tickets, seller-verification documents, backups, and provider logs.
- [ ] Confirm whether cookies, local storage, analytics, crash reporting, or other tracking technologies are used and add any required notice/consent controls.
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
- The application includes profiles, listings and photos, favourites, saved searches, chat messages and attachments, support tickets, reports, seller verification, moderation, and a limited signed-in last-active timestamp.
- The application currently displays a safety notice on listing details and a Help Center guide.

This inventory is based on the current repository implementation and must be rechecked before publication. It is not a complete legal data map.
