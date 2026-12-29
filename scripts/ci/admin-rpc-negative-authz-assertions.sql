-- Runtime negative authorization checks against the disposable PostgreSQL
-- production-schema rehearsal database. This does not replace signed JWT tests
-- against a real Supabase Auth gateway, but exercises the database role and
-- auth.uid() claim path for every browser-callable admin SECURITY DEFINER RPC.

begin;

-- Authenticated non-admin: EXECUTE is granted, but each RPC must reject the
-- caller based on auth.uid() + admin_users membership before touching inputs.
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  'a9000000-0000-4000-8000-000000000009',
  true
);
select set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-000000000009","role":"authenticated"}',
  true
);

do $$
declare
  v_call text;
  v_calls text[] := array[
    'select public.admin_update_user_report(null::uuid,null::text)',
    'select public.admin_update_listing_report(null::uuid,null::text)',
    'select public.admin_review_listing_risk_flag(null::uuid,null::text,null::text)',
    'select public.admin_review_seller_verification(null::uuid,null::text,null::text)',
    'select public.admin_clear_seller_verification_document(null::uuid,null::text)',
    'select public.admin_record_report_evidence_view(null::uuid)',
    'select public.admin_moderate_listing(null::uuid,null::text)',
    'select public.admin_update_support_ticket(null::uuid,null::text,null::boolean,null::text)',
    'select public.admin_record_user_warning(null::uuid,null::text)',
    'select public.admin_record_service_payment_review_note(null::uuid,null::text)'
  ];
  v_blocked boolean;
begin
  foreach v_call in array v_calls loop
    v_blocked := false;
    begin
      execute v_call;
    exception when insufficient_privilege then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'Authenticated non-admin unexpectedly executed admin RPC: %',v_call;
    end if;
  end loop;
end;
$$;

-- Missing identity claim: the same authenticated role must be rejected.
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{}',true);

do $$
declare
  v_call text;
  v_calls text[] := array[
    'select public.admin_update_user_report(null::uuid,null::text)',
    'select public.admin_update_listing_report(null::uuid,null::text)',
    'select public.admin_review_listing_risk_flag(null::uuid,null::text,null::text)',
    'select public.admin_review_seller_verification(null::uuid,null::text,null::text)',
    'select public.admin_clear_seller_verification_document(null::uuid,null::text)',
    'select public.admin_record_report_evidence_view(null::uuid)',
    'select public.admin_moderate_listing(null::uuid,null::text)',
    'select public.admin_update_support_ticket(null::uuid,null::text,null::boolean,null::text)',
    'select public.admin_record_user_warning(null::uuid,null::text)',
    'select public.admin_record_service_payment_review_note(null::uuid,null::text)'
  ];
  v_blocked boolean;
begin
  foreach v_call in array v_calls loop
    v_blocked := false;
    begin
      execute v_call;
    exception when insufficient_privilege then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'Authenticated caller without identity unexpectedly executed admin RPC: %',v_call;
    end if;
  end loop;
end;
$$;

-- Anonymous clients must be denied by function EXECUTE ACL, before RPC code runs.
reset role;
set local role anon;

do $$
declare
  v_call text;
  v_calls text[] := array[
    'select public.admin_update_user_report(null::uuid,null::text)',
    'select public.admin_update_listing_report(null::uuid,null::text)',
    'select public.admin_review_listing_risk_flag(null::uuid,null::text,null::text)',
    'select public.admin_review_seller_verification(null::uuid,null::text,null::text)',
    'select public.admin_clear_seller_verification_document(null::uuid,null::text)',
    'select public.admin_record_report_evidence_view(null::uuid)',
    'select public.admin_moderate_listing(null::uuid,null::text)',
    'select public.admin_update_support_ticket(null::uuid,null::text,null::boolean,null::text)',
    'select public.admin_record_user_warning(null::uuid,null::text)',
    'select public.admin_record_service_payment_review_note(null::uuid,null::text)'
  ];
  v_blocked boolean;
begin
  foreach v_call in array v_calls loop
    v_blocked := false;
    begin
      execute v_call;
    exception when insufficient_privilege then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'Anonymous caller unexpectedly executed admin RPC: %',v_call;
    end if;
  end loop;
end;
$$;

reset role;
set local role service_role;

-- The service role is used by the trusted Edge Function through dedicated
-- server-only RPCs, not the browser-facing administrator RPC set.
do $
declare
  v_call text;
  v_calls text[] := array[
    'select public.admin_update_user_report(null::uuid,null::text)',
    'select public.admin_update_listing_report(null::uuid,null::text)',
    'select public.admin_review_listing_risk_flag(null::uuid,null::text,null::text)',
    'select public.admin_review_seller_verification(null::uuid,null::text,null::text)',
    'select public.admin_clear_seller_verification_document(null::uuid,null::text)',
    'select public.admin_record_report_evidence_view(null::uuid)',
    'select public.admin_moderate_listing(null::uuid,null::text)',
    'select public.admin_update_support_ticket(null::uuid,null::text,null::boolean,null::text)',
    'select public.admin_record_user_warning(null::uuid,null::text)',
    'select public.admin_record_service_payment_review_note(null::uuid,null::text)'
  ];
  v_blocked boolean;
begin
  foreach v_call in array v_calls loop
    v_blocked := false;
    begin
      execute v_call;
    exception when insufficient_privilege then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'Service role unexpectedly executed browser-facing admin RPC: %',v_call;
    end if;
  end loop;
end;
$;

reset role;
rollback;
