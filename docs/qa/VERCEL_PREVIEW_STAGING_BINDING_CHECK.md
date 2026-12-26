# Vercel preview and staging binding verification

**Checked:** 2026-12-23  
**Vercel project:** `go-market`  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Scope:** Read-only deployment, project and environment-variable inspection. No environment values were changed.

## Exact integration preview

- Preview URL: https://go-market-ee4jweshh-go-market2.vercel.app
- Deployment ID: `dpl_kGGwMtV3dxMWKyDVifWZaMoDzyd8`
- State: `READY`
- Target: `preview`
- Branch: `integration/a11y-profile-message-security`
- Commit: `c54e126e96d222132f4e892b6e421e762d57db91`
- Commit message: `docs: audit marketplace browser test coverage gaps`
- Framework: Vite
- Git source: `abdulkareem39582-dotcom/GoMarket`

The deployment detail API independently confirmed the branch and full commit SHA. The Vercel URL fetch returned HTTP 200 and the GoMarket HTML document, so the preview is serving a page. This is a server response check, not a full browser or Supabase integration test.

## Environment target inspection

Vercel project environment metadata (decrypted values were not requested) shows:

| Variable | Preview / Development target | Production target |
|---|---|---|
| `VITE_SUPABASE_URL` | GoMarket-Staging project URL | GoMarket production project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Staging publishable key configured | Production publishable key configured |
| `VITE_TURNSTILE_SITE_KEY` | Staging Turnstile site key configured | Production Turnstile site key configured |

The staging URL resolves to project ref `xrkcbyohxnhbafqgrkfa`; production URL resolves to `rxfqmhcgdzcyqnaezxfp`. These match the intended staging/production separation. No service-role key was present among the Vite browser variables inspected. Other server-side project variables were not decrypted or examined.

## Access and test blockers

- Vercel project reports SSO protection enabled for Preview deployments. A tester who is not authorized through the Vercel team may not be able to open the preview normally. Arrange approved Vercel access or a temporary share link before asking Seller A and Buyer B to test.
- Project password protection is disabled; this does not disable the separate SSO protection.
- Preview HTTP 200 does not prove the frontend successfully connects to Supabase, that Turnstile validates, or that signup works.
- Staging currently has no Auth users/profiles/listings/conversations/messages; create disposable test accounts through the normal signup UI only after tester access is resolved.
- Admin acceptance remains blocked until a staging-only admin is provisioned by the approved process.
- No production deployment, environment edit, domain change, or Supabase change was made.

## Next acceptance steps

1. Give the two testers access to this exact preview deployment without changing production settings.
2. Confirm in the browser that the deployed app is using staging, not production. A safe runtime check should be performed with disposable test users and staging-only records.
3. Create Seller A and Buyer B using separate inboxes through normal signup and email confirmation.
4. Run the two-account acceptance plan in `GO_LIVE_TWO_ACCOUNT_AND_DEVICE_TEST_PLAN.md`.
5. Record each outcome only after real browser/device execution.

**Decision:** The integration preview is ready and correctly targeted at the staging Supabase project at the Vercel environment-configuration level. Two-account testing is not yet unblocked because Preview SSO access and disposable test users are still outstanding.
