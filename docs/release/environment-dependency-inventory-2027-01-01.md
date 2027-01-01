# GoMarket environment and external-dependency inventory

**Reviewed:** 1 January 2027  
**Source:** PR #267 branch `fix/batumi-mvp-rc-20261228`, exact source head `aa166611f6e847f36f3203ed5bba49c0c638523c`; Vercel project environment-variable names inspected with values not decrypted or copied.

## Browser build variables

These are the only application variables read directly by the Vite browser source:

| Variable name | Purpose | Required behavior |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL for the selected environment | Required; app initialization fails if absent |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable browser key | Required; app initialization fails if absent |
| `VITE_TURNSTILE_SITE_KEY` | Public Cloudflare Turnstile site key | Required for signup, login and reset-email requests; auth fails closed if absent. Recovery with an already-issued session does not require a CAPTCHA |

Only public browser-safe values belong in `VITE_*` variables. Never put a Supabase secret/service-role key, database password, JWT signing secret, or Turnstile secret in a `VITE_*` variable or client bundle.

The repository's `.env.example` lists these three names only. CI uses non-production placeholder values for browser build/test runs; those placeholders do not exercise live Supabase or Turnstile.

## Vercel environment names observed

The Vercel project currently has the three browser variables above configured for Preview/Development and Production. The following additional names are present in the Production environment:

- `POSTGRES_URL`
- `POSTGRES_PRISMA_URL`
- `POSTGRES_URL_NON_POOLING`
- `POSTGRES_USER`
- `POSTGRES_HOST`
- `POSTGRES_PASSWORD`
- `POSTGRES_DATABASE`
- `POSTGRES_POOLER_HOST`
- `SUPABASE_PROJECT_REF`
- `SUPABASE_URL`
- `SUPABASE_JWT_SECRET`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The additional names appear to be integration/platform-generated or legacy variables. The current Vite browser source reads only the three `VITE_*` names above; no usage of the extra names was found in the inspected browser entry points and workflows. This is not sufficient evidence to delete them: confirm any Vercel integration, deployment hook, external automation or operator workflow that may depend on them before removal. Their values were not decrypted, displayed in this inventory, or copied to Git.

## External/runtime dependencies

1. **Supabase** — managed Postgres, Auth, PostgREST, Storage, Realtime and configured Edge Functions/cron. Production and staging are separate projects; use the matching project URL and publishable key.
2. **Cloudflare Turnstile** — browser CAPTCHA script at `https://challenges.cloudflare.com/turnstile/v0/api.js`; public site key is supplied as `VITE_TURNSTILE_SITE_KEY`. Supabase Auth must also have the matching server-side CAPTCHA secret/configuration; the secret must remain in Supabase configuration and must never be shipped to the browser.
3. **Vercel** — Vite build, preview deployments and current production hosting. Current project is on Hobby; the project is intended for commercial use, so Hobby is not an eligible commercial launch plan. No upgrade is made by this inventory.
4. **GitHub and GitHub Actions** — source control and CI workflows. CI runs Node.js 24, npm, Playwright/Chromium, PostgreSQL and an isolated local Supabase stack/Supabase CLI for disposable tests; these are CI tooling, not customer runtime services.
5. **Supabase Auth email delivery** — signup confirmation and password-reset links depend on the Auth email-delivery configuration. Actual delivery, sender reputation, rate limits and production recovery-link behavior still require hosted acceptance testing; this inventory does not assert an SMTP provider is configured or verified.
6. **Capacitor** — native wrapper packages exist in the dependency manifest, but native Android/iOS apps are explicitly deferred from the Batumi web MVP.

## Deliberately not asserted

- No secret values, connection strings, keys, tokens, project credentials or database passwords are recorded here.
- No environment variable was added, removed, decrypted or changed in Vercel.
- No DNS/custom-domain cutover, analytics, error-monitoring service or payment provider is assumed to be configured.
- The inventory is a source/configuration-name review, not a successful live integration test.
