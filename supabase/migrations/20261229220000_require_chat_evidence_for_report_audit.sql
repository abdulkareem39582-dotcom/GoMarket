-- Do not record a chat-evidence access event for reports that have no
-- conversation. Such reports may concern an account or listing, not chat.
-- This is a forward-only replacement of the existing audited admin RPC.

CREATE OR REPLACE FUNCTION public.admin_record_report_evidence_view(p_report_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
BEGIN
  IF v_admin_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.admin_users a WHERE a.user_id = v_admin_id
  ) THEN
    RAISE EXCEPTION 'Administrator access is required' USING errcode = '42501';
  END IF;

  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'A report ID is required' USING errcode = '22023';
  END IF;

  SELECT * INTO v_report
  FROM public.user_reports
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User report was not found' USING errcode = 'P0002';
  END IF;

  IF v_report.conversation_id IS NULL THEN
    RAISE EXCEPTION 'This report has no chat conversation evidence' USING errcode = '22023';
  END IF;

  INSERT INTO public.admin_audit_logs(admin_id, report_id, target_user_id, action, notes)
  VALUES (
    v_admin_id,
    v_report.id,
    v_report.reported_user_id,
    'report_evidence_viewed',
    pg_catalog.format('Admin opened chat evidence for report %s.', v_report.id)
  );

  RETURN pg_catalog.jsonb_build_object(
    'report_id', v_report.id,
    'action', 'report_evidence_viewed'
  );
END;
$function$;
