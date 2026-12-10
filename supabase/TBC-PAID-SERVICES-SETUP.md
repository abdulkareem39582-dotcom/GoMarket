# TBC paid-service checkout foundation

This integration is for GoMarket-owned services only (initial service code: `featured_7_days`). It is not for collecting item-sale money or splitting seller proceeds.

## Current scope

- `create-tbc-service-payment` authenticates the signed-in user, verifies ownership of an active listing, uses a server-configured GEL price, creates a pending order, and requests a TBC Checkout session.
- `tbc-service-payment-callback` treats TBC's callback as a notification only. It fetches the payment directly from TBC and checks payment ID, currency, amount, and final status before updating the order, including returned and partially returned payment states. A later verified refund can transition a previously successful order to refunded or partially refunded; stale callbacks cannot revert a refund.
- Signed-in sellers can read only their own orders. Admins can read all service orders through a separate admin-only RLS policy for reconciliation. Neither sellers nor admins can create, edit, or delete payment records from the browser.
- The admin dashboard includes a Service payments view with status filters, listing and seller references, bank payment references, and timestamps. Admins can add internal investigation notes; each note is stored in `admin_audit_logs` with the admin identity and timestamp. The **Refresh from TBC** action invokes `reconcile-tbc-service-payment`, which verifies the signed-in admin against `admin_users`, fetches the payment directly from TBC, checks the payment ID, currency, amount, and merchant reference when returned, and only applies a permitted status transition from the shared server-side transition helper. Every successful reconciliation check is audited. The browser cannot submit a desired payment status, and there is no manual mark-as-paid control. Notes and reconciliation never bypass provider verification.
- Only one pending checkout is allowed per user, listing, and service. The Edge Function checks for an existing pending order, and a partial unique database index prevents simultaneous requests from creating duplicate sessions. A pending order must reach a verified terminal status before another checkout can start. When a seller retries after leaving checkout, the function fetches the existing payment directly from TBC and verifies its ID, currency, amount, and status. It releases the listing for a new checkout only after TBC confirms `Failed` or `Expired`; successful or returned payments require the seller to review payment history/support. If an order has no saved TBC payment ID, the function fails closed and asks the seller to contact support rather than guessing that no charge occurred.
- A verified successful `featured_7_days` payment is passed to the restricted `activate_paid_listing_promotion` database function. The function locks and validates the paid order, confirms the listing still belongs to the payer and is active, and creates one seven-day active `listing_promotions` row linked uniquely to that order. Repeated callbacks/reconciliation attempts are idempotent. It never creates an activation for pending, failed, expired, refunded, partially refunded, or mismatched orders. If another free or paid promotion is already pending/active, activation is blocked and recorded for administrator review; the bank payment remains recorded as succeeded and must not be charged again.

## Required Supabase Edge Function secrets

Set these only in Supabase Edge Function secrets (never in Vite variables or browser code):

- `TBC_API_KEY`
- `TBC_CLIENT_ID`
- `TBC_CLIENT_SECRET`
- `TBC_CALLBACK_URL` — public HTTPS URL for the deployed `tbc-service-payment-callback` function; add the same URL in the TBC merchant dashboard.
- `GO_MARKET_PAYMENT_RETURN_URL` — HTTPS URL in GoMarket that explains the payment is being verified.
- `TBC_FEATURED_7D_AMOUNT_GEL` — approved fixed price, decimal with up to two places.
- `APP_ORIGIN` — production GoMarket origin (defaults to `https://go-market-one.vercel.app`).

Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Never expose the service-role key to the client.

## Merchant onboarding

TBC requires merchant registration and credentials before live checkout. The website also needs its legal terms, return/refund policy, privacy policy, delivery/service policy, and contact details before going live. Confirm with TBC that the merchant account is approved for the exact paid service and currency.

## Safe rollout sequence

1. Approve the service price and the exact promotion policy (duration, eligibility, refund handling, and whether approval is required before payment).
2. Obtain TBC merchant credentials and developer API key.
3. Review and apply `supabase/migrations/20261210030000_listing_promotions.sql` if not already applied, then `paid-service-payment-orders.sql`, then `paid-featured-promotion-activation.sql` in that order. The last script adds a service-role-only database function and a unique payment-order link; it is not applied automatically.
4. Deploy `create-tbc-service-payment` and `reconcile-tbc-service-payment` with JWT gateway verification enabled; deploy `tbc-service-payment-callback` with JWT gateway verification disabled because TBC cannot send a GoMarket user JWT. The callback independently verifies every notification by fetching payment details from TBC. Set secrets and register the callback URL in the TBC merchant dashboard.
5. Test with TBC's test process and verify successful, failed, expired, fully returned, partially returned, duplicate, mismatched-amount, callback-retry, duplicate activation, listing no longer eligible, existing free-promotion conflict, admin-only access, and reconciliation audit cases.
6. Only then add the seller-facing checkout UI and connect verified paid orders to promotion activation.

No secrets, live credentials, database migration, function deployment, or live payment action are included in this repository change.
