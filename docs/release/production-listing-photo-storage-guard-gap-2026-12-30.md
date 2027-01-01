# Production listing-photo integrity gap — 30 Dec 2026

## Status

**P1 release blocker: production Storage deletion is still owner-folder-only.** This is a read-only comparison of the live staging and production projects. No hosted objects, policies, functions, triggers, or database rows were changed.

## Live evidence

Projects checked:
- Staging: `xrkcbyohxnhbafqgrkfa`
- Production: `rxfqmhcgdzcyqnaezxfp`

Read-only inspection of `pg_policies` on `storage.objects` found:

| Environment | Listing-photo DELETE policy |
|---|---|
| Staging | `Users delete unreferenced listing photos in their own folder`, calling `listing_photo_guard.can_delete_unreferenced_listing_photo(bucket_id, name)` |
| Production | `Users delete photos in their own folder`, checking only that the first path folder equals `auth.uid()` |

Function existence was checked with `to_regprocedure`:
- Staging has `listing_photo_guard.can_delete_unreferenced_listing_photo(text,text)` and `listing_photo_guard.guard_listing_photo_reference_changes()`.
- Production has neither function.
- The profile-avatar reference trigger function `listing_photo_guard.guard_profile_avatar_reference_change()` is absent from both environments.

The production policy is therefore materially weaker than staging. An authenticated seller can issue a direct Storage DELETE against any object in their own `listing-photos/{user_id}/...` folder without the database checking whether the object is still referenced by a listing. Client-side checks in `src/lib/my-ads-utils.js` are not an authorization boundary and can be bypassed by direct API calls.

The branch contains `supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql`, which is the staging implementation of reference-aware deletion and serialized listing-reference changes. It is not present in the live production schema. Do not assume that migration can be replayed blindly: production must first be checked for exact table, trigger, schema, function, grants, and policy compatibility, and the migration's current form must be rehearsed against a production-derived schema.

## Related seller-profile lifecycle finding

`src/SellerProfile.jsx` uploads profile avatars into the public `listing-photos` bucket at `{user_id}/profile-avatar-...`. If the account/seller context changes after upload, `saveProfile` returns without cleaning up the uploaded object. If the profile update fails, the catch path also leaves the new object behind. A successful avatar replacement does not remove the old avatar.

This currently creates an orphan-storage risk rather than a demonstrated cross-user disclosure: the bucket is publicly readable by design. Do not add client-side avatar cleanup until the production deletion policy is reference-aware; otherwise cleanup could remove an object that a profile or listing still references. The reference-aware guard should include profile avatar URLs as well as listing photo references before any cleanup is enabled.

## Required remediation sequence

1. Recover/review the current migration source and validate the guard against production's actual schema.
2. Produce a new forward-only production migration if the existing migration is not safely portable; do not replay a staging migration ID as provenance.
3. Add the profile-avatar reference trigger as well as listing-reference protection. Preserve legacy references, and serialize attach/detach/delete on the same per-object lock.
4. Rehearse direct authenticated Storage DELETE attempts for referenced listing photos, shared photo URLs, current profile avatars, unreferenced owner objects, cross-owner objects, and concurrent attach-vs-delete.
5. Verify production function owners, `SECURITY DEFINER` search paths, EXECUTE ACLs, trigger coverage, and final Storage policy expression before requesting explicit approval for any production rollout.

## Release decision

Do not mark production listing-photo integrity as verified. Keep the client-side cleanup utilities fail-closed, but recognize that they cannot compensate for the live production Storage policy. No production or staging mutation was performed during this audit.


## Additional staging drift discovered in trigger inventory

A second read-only query of non-internal triggers on `public.listings` and `public.profiles` found that staging has `guard_listing_photo_reference_changes` on listings, but **does not have** the profile-avatar trigger. The corresponding function `listing_photo_guard.guard_profile_avatar_reference_change()` is also absent in staging. Production has neither listing-photo guard trigger nor profile-avatar guard trigger.

The staging migration ledger records three older guard migrations:
- `20261213103908 guard_shared_listing_photo_deletion`
- `20261213104004 isolate_listing_photo_guard_functions`
- `20261213104128 include_legacy_photo_path_references`

The current PR branch instead contains the later consolidated migration `20261227130000_guard_shared_listing_photo_references.sql`, which defines both the listing-reference trigger and a profile-avatar reference trigger. The staging ledger does not contain version `20261227130000`; the three earlier migration SQL files are also absent from the current repository path history. Thus, the missing avatar trigger is not evidence that the later migration was partially applied; it is a difference between the older live staging implementation and the newer branch migration.

The staging DELETE policy's SECURITY DEFINER predicate does check existing profile avatar URLs during deletion, but without the profile trigger there is no shared advisory-lock serialization for concurrent avatar attachment/detachment versus deletion. Therefore staging is not a complete concurrency rehearsal of the newer migration's intended listing + avatar lifecycle.

The queried `supabase_migrations.schema_migrations` table returned no matching `20261227130000` version in either environment. Do not infer migration provenance from the live objects alone; the Supabase migration ledger lists the older three staging versions above, while production's ledger has no photo-guard migrations. The exact live functions, triggers, and policy expressions remain the source of truth for current behavior.
