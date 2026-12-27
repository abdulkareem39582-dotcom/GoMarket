# Main Branch Accessibility and Dependency CI Repair Plan

**Goal:** Make the existing accessibility regression tests pass on `main` and restore a reproducible, audited dependency baseline without importing unrelated marketplace features.

**Base:** `main` at `cbef68e91129d1a365ebeae1848e8354abb37a6f`.  
**Branch:** `fix/main-accessibility-focus-ci-20261227`.

## Scope

- Add skip navigation, named search landmarks, reusable dialog focus management, Escape handling and focus management for seller/admin/support/report dialogs.
- Add visible keyboard-focus styling required by the existing accessibility test.
- Bring the tested integration dependency baseline into main: Capacitor 9.2.0, the repository's existing safe overrides and the matching committed `package-lock.json`.
- Replace the unsafe Android placeholder-backend workflow with a fail-closed staging configuration gate.
- No new packages are introduced; package versions are updated to the exact already-tested integration baseline.

## Steps and verification

- [x] Reproduce the main-branch accessibility test failure on Dependabot PRs #203 and #204.
- [x] Apply focused accessibility source changes; no full integration files were copied.
- [x] Add the visible keyboard-focus CSS required by the existing test.
- [x] Identify the old main dependency tree's 2 high and 3 moderate transitive findings through `@capacitor/assets`.
- [x] Add the matching integration lockfile, Capacitor 9.2.0 versions and existing overrides for `node-html-parser` 9.0.22 and `plist` 5.2.2.
- [x] Update native package tests to verify all four Capacitor platform packages remain aligned at 9.2.0.
- [x] Replace the Android workflow's example Supabase URL and placeholder publishable key with a fail-closed staging configuration check.
- [x] Require `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY`; reject the placeholder; use `npm ci`.
- [x] Restrict the Android workflow token to `contents: read`, disable persisted checkout credentials and check out the exact PR head SHA.
- [x] Verify exact source commit `44f4a43afe7e6b155768c63f2a0ff173f8e3d8c7`: GoMarket CI #52011409635 passed 275/275 tests, npm audit found 0 vulnerabilities, production build passed and 4 Playwright smoke tests passed.
- [x] Web build #52011409634 passed.
- [x] Android workflow #52011409648 failed closed at the missing staging-key gate; no APK was produced. The earlier placeholder-config artifact from run #52010744133 must not be used.
- [x] Keep the PR draft and unmerged; owner approval is still required.

## Safety

No database, Storage, Auth, Vercel production deployment, secret or environment variable was changed. No tests were removed or weakened. Android remains blocked until the owner adds the staging publishable key to GitHub Actions secrets. iOS and physical-device acceptance remain separate.
