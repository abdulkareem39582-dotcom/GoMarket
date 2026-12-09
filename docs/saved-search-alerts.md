# Saved Search Alerts

GoMarket lets authenticated buyers save a snapshot of the current marketplace filters.
Saved searches are private to their owner and can be restored or deleted from the
marketplace filter area.

When a new listing becomes active, a database trigger compares it with saved
search filters for other users. Matching searches create one in-app
`user_notifications` row per saved-search/listing pair. The existing
notification center displays the alert; selecting it opens the matching listing.

Supported match criteria:
- Search words (all terms must appear in listing text or category details)
- Category and city
- Condition
- Currency and minimum/maximum price

Sorting and favourites are intentionally not part of a saved-search alert.
Saved-search records use owner-scoped RLS and narrow column privileges. The
notification trigger is SECURITY DEFINER with an empty search path and writes
notifications server-side; browser users cannot create notifications directly.

The migration is branch-only until explicitly approved for deployment. No
staging or production database changes are made by this feature branch.
