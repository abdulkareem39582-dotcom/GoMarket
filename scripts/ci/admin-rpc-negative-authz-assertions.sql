-- Runtime negative authorization checks against the disposable PostgreSQL
-- production-schema rehearsal database. This does not replace signed JWT tests
-- against a real Supabase Auth gateway, but exercises the database role and
-- auth.uid() claim path for every browser-callable admin SECURITY DEFINER RPC.

begin;

-- Synthetic administrator/report fixture for a positive authorized RPC check.
-- All rows are inside this transaction and are rolled back at the end.
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
values
  ('a9100000-0000-4000-8000-000000000010','admin-rpc-admin@example.invalid','{}'::jsonb,now()),
  ('a9200000-0000-4000-8000-000000000020','admin-rpc-reporter@example.invalid','{}'::jsonb,now()),
  ('a9300000-0000-4000-8000-000000000030','admin-rpc-target@example.invalid','{}'::jsonb,now());

insert into public.admin_users(user_id)
values ('a9100000-0000-4000-8000-000000000010');

-- The report rate-limit trigger requires an authenticated actor even
-- though the fixture itself is inserted by the disposable database owner.
select set_config(
  'request.jwt.claim.sub',
  'a9200000-0000-4000-8000-000000000020',
  true
);
select set_config('request.jwt.claims',
  '{"sub":"a9200000-0000-4000-8000-000000000020","role":"authenticated"}',
  true
);

insert into public.user_reports(id,reporter_id,reported_user_id,reason,status)
values (
  'b9100000-0000-4000-8000-000000000010',
  'a9200000-0000-4000-8000-000000000020',
  'a9300000-0000-4000-8000-000000000030',
  'Disposable admin RPC authorization test',
  'open'
);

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

-- Positive administrator path: an authenticated admin can use the RPC,
-- and the mutation is paired with the expected audit event.
select set_config(
  'request.jwt.claim.sub',
  'a9100000-0000-4000-8000-000000000010',
  true
);
select set_config('request.jwt.claims',
  '{"sub":"a9100000-0000-4000-8000-000000000010","role":"authenticated"}',
  true
);

do $positive_admin$
declare
  v_result jsonb;
begin
  select public.admin_update_user_report(
    'b9100000-0000-4000-8000-000000000010',
    'reviewing'
  ) into v_result;

  if v_result->>'status' <> 'reviewing'
     or (select status from public.user_reports
         where id='b9100000-0000-4000-8000-000000000010') <> 'reviewing'
     or (select count(*) from public.admin_audit_logs
         where admin_id='a9100000-0000-4000-8000-000000000010'
           and report_id='b9100000-0000-4000-8000-000000000010'
           and action='report_marked_reviewing') <> 1 then
    raise exception 'Administrator RPC positive path did not update and audit the report: %',v_result;
  end if;
end;
$positive_admin$;

-- A valid admin must not create a chat-evidence audit event for a report
-- without a conversation. The function must reject before inserting the event.
do $evidence_guard$
declare
  v_rejected boolean := false;
begin
  begin
    perform public.admin_record_report_evidence_view(
      'b9100000-0000-4000-8000-000000000010'
    );
  exception when invalid_parameter_value then
    v_rejected := true;
  end;

  if not v_rejected then
    raise exception 'Evidence-view RPC accepted a report without a conversation';
  end if;

  if exists (
    select 1
    from public.admin_audit_logs
    where admin_id = 'a9100000-0000-4000-8000-000000000010'
      and report_id = 'b9100000-0000-4000-8000-000000000010'
      and action = 'report_evidence_viewed'
  ) then
    raise exception 'Evidence-view audit event was written for a report without a conversation';
  end if;
end;
$evidence_guard$;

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
do $service_role$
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
$service_role$;

reset role;
rollback;
