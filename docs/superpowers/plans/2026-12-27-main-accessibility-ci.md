# Main Branch Accessibility CI Repair Plan

**Goal:** Make the existing `tests/accessibility-focus.test.js` pass on `main` without importing unrelated marketplace changes from the large integration branch.

**Base:** `main` at `cbef68e91129d1a365ebeae1848e8354abb37a6f`.  
**Branch:** `fix/main-accessibility-focus-ci-20261227`.  
**Scope:** Apply only the accessibility patches for skip navigation, named search landmarks, reusable dialog focus management, Escape handling and focus management for seller/admin/support/report dialogs. Existing CSS and HTML title assertions already pass and are not rewritten.

## Steps and verification

- [x] Reproduce the four failing assertions from the existing accessibility test on Dependabot PRs #203 and #204 (271 passed, 4 failed).
- [x] Apply the exact existing accessibility commit patches to the main-branch file versions; no full integration files were copied.
- [x] Verify all static contract assertions before committing.
- [ ] Run GitHub Actions on this branch and confirm regression tests, production build and Playwright smoke tests.
- [ ] Open a draft PR to main; do not merge it.

## Safety

No database, Storage, Auth, Vercel production deployment, secrets or environment variables are changed. No dependencies are added. The existing test is preserved; no assertions are removed or weakened.
