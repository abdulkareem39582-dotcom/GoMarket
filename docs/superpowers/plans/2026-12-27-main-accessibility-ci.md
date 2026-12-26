# Main Branch Accessibility and Dependency CI Repair Plan

**Goal:** Make the existing accessibility regression tests pass on `main` and restore a reproducible, audited dependency baseline without importing unrelated marketplace features.

**Base:** `main` at `cbef68e91129d1a365ebeae1848e8354abb37a6f`.  
**Branch:** `fix/main-accessibility-focus-ci-20261227`.

## Scope

- Add skip navigation, named search landmarks, reusable dialog focus management, Escape handling and focus management for seller/admin/support/report dialogs.
- Add the visible keyboard-focus CSS required by the existing accessibility test.
- Bring the tested integration dependency baseline into main: Capacitor 9.2.0, the repository's existing safe overrides, and the matching committed `package-lock.json`.
- No new packages are introduced; package versions are updated to the exact already-tested integration baseline.

## Steps and verification

- [x] Reproduce the main-branch accessibility test failure on Dependabot PRs #203 and #204.
- [x] Apply the focused accessibility source changes; no full integration files were copied.
- [x] Add the CSS focus styles required by the existing test.
- [x] Confirm all 275 main-branch tests pass on the focused repair branch before dependency audit (including the previously failing accessibility tests).
- [x] Identify the audit failure root cause: old main dependency tree pulled vulnerable `domutils` and `css-what` through `@capacitor/assets`.
- [x] Select the exact integration dependency baseline: Capacitor 9.2.0, `node-html-parser` override 9.0.22, `plist` override 5.2.2, and the matching lockfile. Integration CI has 519 passing tests, 10 Playwright passes and 0 high-severity audit vulnerabilities on this baseline.
- [x] Update the native package test to assert all four Capacitor platform packages remain aligned at 9.2.0; retain the Android workflow checks without forcing an unrelated setup-java action upgrade.
- [x] Replace the main Android workflow's example Supabase URL and placeholder publishable key with the integration workflow's fail-closed staging configuration check; no APK is built without the staging key.
- [x] Add regression assertions that reject the placeholder backend configuration and require the staging key.
- [ ] Run GitHub Actions on the updated PR head and verify the full suite, production build, Playwright smoke tests and npm audit.
- [ ] Keep the PR draft; do not merge without owner approval.

## Safety

No database, Storage, Auth, Vercel production deployment, secrets or environment variables are changed. No tests are removed or weakened. Android/iOS native builds remain separate: Android requires the missing staging publishable-key Actions secret; iOS runner allocation remains unresolved.
