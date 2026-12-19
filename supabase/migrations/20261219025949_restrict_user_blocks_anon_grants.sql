-- The block-list table is private to authenticated users. RLS already
-- scopes rows to the owner; remove inherited anonymous table/column grants
-- so anonymous clients cannot even attempt block-list operations.
revoke all privileges on table public.user_blocks from anon;
revoke all privileges (blocker_id, blocked_id, created_at) on table public.user_blocks from anon;
