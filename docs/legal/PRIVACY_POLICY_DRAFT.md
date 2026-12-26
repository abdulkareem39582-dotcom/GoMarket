# GoMarket Privacy Policy — Working Draft

> **Not ready for publication.** This is an implementation-aligned working draft, not legal advice or a statement of legal compliance. Before publishing, the GoMarket operator must complete every bracketed item, verify the actual production configuration and retention periods, and obtain review by a lawyer familiar with Georgian data-protection law.

**Effective date:** [Insert date]  
**Operator / data controller:** [Insert full legal name and legal form]  
**Registered address:** [Insert registered address]  
**Privacy contact:** gomarket.ge@gmail.com [Confirm this mailbox is monitored for privacy requests.]

## 1. Scope

This notice describes how GoMarket handles information when people browse the classifieds marketplace, create accounts, publish listings, contact sellers, save listings, submit reports, or contact customer care.

GoMarket is intended to help people in Georgia discover and communicate about goods, services, property, vehicles, and job listings. The operator details above must be completed before this notice is treated as final.

## 2. Information we handle

Depending on how you use GoMarket, information may include:

- **Account information:** email address, authentication identifiers, account status, and information you choose to add to your profile, such as display name, avatar, biography, and location.
- **Listings:** titles, descriptions, prices, currency, city, category-specific details, and photos you upload. Public active listings are visible to visitors.
- **Messages and attachments:** message content, voice recordings, photos, conversation identifiers, and delivery/read metadata needed to provide chat.
- **Saved items:** the listings you add to favourites and saved-search preferences.
- **Trust and safety information:** reports, blocks, moderation decisions, seller verification status, and documents submitted for seller verification. Verification documents are restricted to authorized review workflows.
- **Customer-care information:** support ticket subjects, categories, messages, and replies.
- **Listing-view data:** when a visitor opens an active listing that they do not own, the app creates a random browser-session identifier in session storage and records the listing ID, that identifier, and the view timestamp. A unique constraint is used to avoid counting the same listing more than once for the same browser-session identifier. Sellers can see view counts for their own listings; the visitor identifier is not exposed to sellers through the listing-view SELECT policy. Confirm retention and deletion periods for these records before publication.
- **Browser/device storage:** the app uses browser local storage for language and accessibility preferences, saved searches, chat theme preferences, and hidden-conversation preferences. It uses session storage for a listing-view session identifier and a temporary welcome-dialog dismissal preference. Supabase authentication also persists the signed-in session in browser storage using its configured client defaults. Users sharing a device should sign out and avoid saving sessions on public devices. Confirm the exact authentication storage configuration and provide any legally required storage/cookie notice before publication.
- **Activity data:** GoMarket's optional first-party last-active tracking is currently disabled. The `user_activity` table and `record_user_activity` database function are not deployed in either staging or production, and the app now keeps this feature off unless an explicit environment flag is enabled after the schema and acceptance tests are deployed. If enabled in a future release, it is intended to store only the signed-in account's latest activity timestamp.
- **Technical log data:** Supabase service logs can include request metadata such as IP address, user-agent, request time/path, and approximate region. Hosting and other infrastructure providers may process similar technical metadata for service operation, abuse prevention, and troubleshooting. Confirm exact provider roles, retention periods, subprocessors, and international-transfer disclosures before publication.

Do not include passwords, one-time verification codes, payment-card details, or other secrets in listing descriptions or messages.

## 3. How information is used

Information is used to:

- create and secure accounts and verify email addresses;
- publish, display, search, filter, and manage listings;
- provide buyer–seller conversations and attachment delivery;
- remember favourites and saved searches;
- calculate seller-facing listing and conversation statistics;
- process reports, blocks, seller verification, moderation, and customer-care requests;
- detect abuse, enforce platform rules, investigate security incidents, and protect users;
- maintain, troubleshoot, and improve GoMarket.

## 4. What other people can see

- Active, unexpired listings and the information included in them can be viewed publicly.
- Your public profile fields and seller-trust indicators may be shown with your listings.
- Messages and attachments are available to the participants in the relevant conversation, subject to safety controls.
- Information you voluntarily include in a listing, such as a phone number or email address, may be visible to visitors. Do not publish contact details unless you intend to share them.
- Seller-verification documents are not intended to be public; access is restricted to authorized administrators.

Review each listing before publishing it. Removing a listing may not remove information another user has independently copied or retained.

## 5. Service providers and disclosures

GoMarket uses service providers to operate the product. The current implementation uses:

- **Supabase** for authentication, database, and file storage. The current production Supabase project reports the `ap-northeast-1` region (Tokyo, Japan); confirm the applicable provider transfer and subprocessor disclosures with Supabase before publication;
- **Vercel** for website hosting and deployment infrastructure. The currently assigned production deployment reports serverless function region `iad1` (Washington, D.C. area); this is not a complete statement of all Vercel processing, edge, logging, or storage locations;
- **Cloudflare Turnstile** for CAPTCHA / automated-abuse protection.

The operator must verify the current contracts, subprocessors, data locations, international-transfer safeguards, and provider retention settings before publication. Information may be disclosed where necessary to provide the service, protect users, respond to lawful requests, or address fraud and security incidents. GoMarket does not sell personal information to advertisers.

## 6. Storage, retention, and deletion

Information is retained for as long as needed to operate the marketplace, maintain account and transaction-related records, handle disputes and reports, protect platform security, and meet applicable legal obligations.

**Before publication, specify and verify:** account-deletion process; retention periods for messages, reports, moderation/audit records, support tickets, verification documents, backups, and provider logs; and how deletion requests affect records that must be retained for safety or legal reasons.

You can contact the privacy mailbox above to request access, correction, or deletion, subject to identity checks and applicable legal exceptions. Do not promise immediate or complete erasure until the operator has verified all connected systems, backups, and retention obligations.

## 7. Security

GoMarket uses access controls and technical safeguards intended to protect accounts, listings, conversations, and uploaded files. No internet service can guarantee absolute security. Use a unique password, keep verification codes private, and report suspected account compromise promptly.

## 8. International processing

GoMarket's infrastructure providers may process or store information in locations outside the country where you live. Before publication, the operator must confirm the production project region, provider locations, applicable transfer mechanisms, and the disclosures required by Georgian law.

## 9. Your choices and rights

Depending on applicable law, you may have rights to request access to, correction of, deletion of, or restrictions on the processing of your personal information, and to raise an objection or complaint. Contact the privacy mailbox above. The operator must add the correct supervisory-authority and complaint information after legal review.

## 10. Children

GoMarket is not designed for people who are not legally able to enter into the relevant agreements. The operator must confirm and publish an age policy appropriate to the service and applicable law.

## 11. Changes and contact

We may update this notice when the service or applicable requirements change. The current version should show its effective date and be accessible from every page.

**Privacy contact:** gomarket.ge@gmail.com  
**Operator legal name and address:** [Complete before publication]
