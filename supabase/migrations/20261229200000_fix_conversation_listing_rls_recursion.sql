-- Break the listings <-> conversations RLS dependency cycle.
-- The helper is intentionally narrow: it only answers whether auth.uid() is
-- already a buyer in a conversation for the supplied listing.
CREATE OR REPLACE FUNCTION public.user_has_listing_conversation(p_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations AS conversation
    WHERE conversation.listing_id = p_listing_id
      AND conversation.buyer_id = (SELECT auth.uid())
  );
$function$;

ALTER FUNCTION public.user_has_listing_conversation(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.user_has_listing_conversation(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_listing_conversation(uuid)
  TO authenticated;

DROP POLICY IF EXISTS "Buyers can view listings in their conversations"
  ON public.listings;

CREATE POLICY "Buyers can view listings in their conversations"
  ON public.listings
  FOR SELECT
  TO authenticated
  USING (public.user_has_listing_conversation(id));
