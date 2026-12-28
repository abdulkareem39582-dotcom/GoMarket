-- Break the user_reports -> messages -> conversations -> user_reports RLS cycle.
-- This helper validates the complete report relationship while bypassing the
-- involved table policies only inside this narrow, auth.uid()-bound predicate.
CREATE OR REPLACE FUNCTION private.can_submit_chat_report(
  p_conversation_id uuid,
  p_reporter_id uuid,
  p_reported_user_id uuid,
  p_message_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    p_reporter_id = (SELECT auth.uid())
    AND p_reporter_id IS DISTINCT FROM p_reported_user_id
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = p_conversation_id
        AND (
          (conversation.buyer_id = p_reporter_id AND conversation.seller_id = p_reported_user_id)
          OR
          (conversation.seller_id = p_reporter_id AND conversation.buyer_id = p_reported_user_id)
        )
    )
    AND (
      p_message_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.messages AS message
        WHERE message.id = p_message_id
          AND message.conversation_id = p_conversation_id
          AND message.sender_id = p_reported_user_id
          AND message.sender_id <> (SELECT auth.uid())
      )
    );
$function$;

ALTER FUNCTION private.can_submit_chat_report(uuid, uuid, uuid, uuid) OWNER TO postgres;

-- private is not an exposed Data API schema. USAGE is needed for the RLS
-- expression to resolve this helper; no private table privileges are granted.
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.can_submit_chat_report(uuid, uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.can_submit_chat_report(uuid, uuid, uuid, uuid)
  TO authenticated;

ALTER POLICY "Users can submit reports about chat participants"
ON public.user_reports
WITH CHECK (
  private.can_submit_chat_report(
    conversation_id,
    reporter_id,
    reported_user_id,
    message_id
  )
);
