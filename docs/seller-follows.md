# Seller Following

Buyers can follow another account from that seller's public profile and unfollow
at any time. The profile shows an aggregate follower count. Guests can see the
count and are prompted to sign in before following.

The `seller_follows` table stores one row per follower/seller pair. Row-level
security restricts reads, inserts and deletes to the follower's own rows; it
does not expose follower identities to other users. A separate
`get_seller_follower_count(uuid)` function returns only an aggregate count.

When a followed seller publishes a new active listing, a database trigger adds
an in-app notification to each follower. It handles both newly inserted active
listings and drafts that become active later. Notifications are deduplicated by
follower/listing pair and open the corresponding listing through the existing
notification center. Sellers do not receive notifications about their own ads.

The migration is committed in the repository but still needs to be applied to
the target Supabase project before seller following and its notifications work
there. No production migration or deployment is performed by this code change.
