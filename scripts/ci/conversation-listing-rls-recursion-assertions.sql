-- Verify the recursion-safe listing/conversation RLS helper and exercise
-- a buyer-created conversation against the schema-only disposable database.
DO $$
DECLARE
  v_owner name;
  v_security_definer boolean;
  v_config text[];
  v_policy_qual text;
  v_signature regprocedure := 'public.user_has_listing_conversation(uuid)'::regprocedure;
BEGIN
  SELECT owner_role.rolname, proc.prosecdef, proc.proconfig
    INTO v_owner, v_security_definer, v_config
  FROM pg_proc AS proc
  JOIN pg_roles AS owner_role ON owner_role.oid = proc.proowner
  WHERE proc.oid = v_signature;

  IF v_owner IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'RLS helper owner must be postgres; found %', v_owner;
  END IF;
  IF v_security_definer IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'RLS helper must be SECURITY DEFINER';
  END IF;
  IF NOT coalesce(v_config @> ARRAY['search_path=""'], false) THEN
    RAISE EXCEPTION 'RLS helper must use an empty fixed search_path; found %', v_config;
  END IF;
  IF has_function_privilege('anon', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'RLS helper must not be executable by anon';
  END IF;
  IF NOT has_function_privilege('authenticated', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'RLS helper must be executable by authenticated';
  END IF;

  SELECT qual INTO v_policy_qual
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'listings'
    AND policyname = 'Buyers can view listings in their conversations';

  IF v_policy_qual IS NULL
     OR position('user_has_listing_conversation' IN lower(v_policy_qual)) = 0
     OR position('conversations' IN lower(v_policy_qual)) > 0 THEN
    RAISE EXCEPTION 'Listing policy must call the helper without querying conversations directly: %', v_policy_qual;
  END IF;
END
$$;

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'qa-rls-seller@example.invalid', '{"display_name":"QA RLS Seller"}', now()),
  ('22222222-2222-4222-8222-222222222222', 'qa-rls-buyer@example.invalid', '{"display_name":"QA RLS Buyer"}', now());

INSERT INTO public.listings (user_id, title, price, city, category, condition, description, status, currency)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Disposable RLS smoke listing',
  10,
  'Batumi',
  'Electronics',
  'Used',
  'This row is rolled back by the smoke test.',
  'active',
  'GEL'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

DO $$
DECLARE
  v_conversation_id uuid;
  v_visible_listings integer;
  v_visible_conversations integer;
BEGIN
  INSERT INTO public.conversations (listing_id, buyer_id, seller_id)
  VALUES (
    (SELECT id FROM public.listings WHERE title = 'Disposable RLS smoke listing'),
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111'
  )
  RETURNING id INTO v_conversation_id;

  IF v_conversation_id IS NULL THEN
    RAISE EXCEPTION 'Buyer conversation insert returned no id';
  END IF;

  SELECT count(*) INTO v_visible_listings
  FROM public.listings
  WHERE title = 'Disposable RLS smoke listing';

  SELECT count(*) INTO v_visible_conversations
  FROM public.conversations
  WHERE id = v_conversation_id;

  IF v_visible_listings <> 1 OR v_visible_conversations <> 1 THEN
    RAISE EXCEPTION 'Buyer cannot read the listing/conversation after insert (listings %, conversations %)',
      v_visible_listings, v_visible_conversations;
  END IF;
END
$$;

RESET ROLE;
ROLLBACK;
