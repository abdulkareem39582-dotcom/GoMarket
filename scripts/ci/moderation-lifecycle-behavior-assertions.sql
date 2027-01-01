-- Behavioral tests for the production-specific moderation lifecycle candidate.
-- Runs only in the disposable schema-only PostgreSQL CI database.
-- Synthetic fixtures are removed before the smoke workflow continues.
--
-- The fixture modification is deliberately committed between transactions:
-- the listings updated_at trigger uses transaction time, so a same-transaction
-- edit would not model a later seller edit after the moderation pause.

begin;

insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at)
values
  ('a1000000-0000-4000-8000-000000000001','moderation-admin-smoke@example.invalid','{}'::jsonb,now()),
  ('a2000000-0000-4000-8000-000000000002','moderation-target-smoke@example.invalid','{}'::jsonb,now()),
  ('a3000000-0000-4000-8000-000000000003','moderation-ban-smoke@example.invalid','{}'::jsonb,now()),
  ('a4000000-0000-4000-8000-000000000004','moderation-recovery-smoke@example.invalid','{}'::jsonb,now()),
  ('a5000000-0000-4000-8000-000000000005','moderation-stale-recovery-smoke@example.invalid','{}'::jsonb,now()),
  ('a6000000-0000-4000-8000-000000000006','moderation-fresh-recovery-smoke@example.invalid','{}'::jsonb,now());

insert into public.admin_users(user_id)
values ('a1000000-0000-4000-8000-000000000001');

insert into public.listings(id,user_id,title,price,city,category,condition,status)
values
  ('b2000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002','Moderation lifecycle unchanged fixture',10,'Batumi','Electronics','Used','active'),
  ('b2000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000002','Moderation lifecycle modified fixture',11,'Batumi','Electronics','Used','active'),
  ('b3000000-0000-4000-8000-000000000003','a3000000-0000-4000-8000-000000000003','Moderation ban fixture',12,'Batumi','Electronics','Used','active');

-- Old operation lock eligible for the original-operation age gate.
insert into public.user_moderation_operation_locks(
  target_user_id,operation_id,admin_id,action,state,acquired_at,updated_at
) values (
  'a4000000-0000-4000-8000-000000000004',
  'c4000000-0000-4000-8000-000000000004',
  'a1000000-0000-4000-8000-000000000001',
  'restore','needs_reconciliation',now()-interval '181 seconds',now()-interval '181 seconds'
);

-- A prior recovery attempt may be reclaimed only after its own 180-second idle age.
insert into public.user_moderation_operation_locks(
  target_user_id,operation_id,admin_id,action,state,reconciliation_admin_id,acquired_at,updated_at
) values (
  'a5000000-0000-4000-8000-000000000005',
  'c5000000-0000-4000-8000-000000000005',
  'a1000000-0000-4000-8000-000000000001',
  'restore','reconciling','a1000000-0000-4000-8000-000000000001',
  now()-interval '400 seconds',now()-interval '181 seconds'
);

-- A recent operation must remain unavailable for manual recovery.
insert into public.user_moderation_operation_locks(
  target_user_id,operation_id,admin_id,action,state,acquired_at,updated_at
) values (
  'a6000000-0000-4000-8000-000000000006',
  'c6000000-0000-4000-8000-000000000006',
  'a1000000-0000-4000-8000-000000000001',
  'restore','needs_reconciliation',now()-interval '30 seconds',now()-interval '30 seconds'
);

set local role service_role;

-- service_role retains SELECT for the trusted Edge Function, but direct
-- INSERT/UPDATE/DELETE on current moderation state and history must be denied.
do $service_role_write$
declare
  v_statement text;
  v_statements text[] := array[
    'insert into public.user_moderation(user_id,status) values (''a2000000-0000-4000-8000-000000000002'',''active'')',
    'update public.user_moderation set reason=''direct write attempt'' where user_id=''a2000000-0000-4000-8000-000000000002''',
    'delete from public.user_moderation_events where target_user_id=''a2000000-0000-4000-8000-000000000002''',
    'insert into public.user_moderation_events(operation_id,target_user_id,admin_id,action) values (''d2000000-0000-4000-8000-000000000002'',''a2000000-0000-4000-8000-000000000002'',''a1000000-0000-4000-8000-000000000001'',''operation_failed'')',
    'insert into public.user_moderation_listing_snapshots(suspension_event_id,listing_id,seller_id,previous_status) values (''d3000000-0000-4000-8000-000000000003'',''b2000000-0000-4000-8000-000000000002'',''a2000000-0000-4000-8000-000000000002'',''active'')'
  ];
  v_denied boolean;
begin
  perform count(*) from public.user_moderation;
  perform count(*) from public.user_moderation_events;
  perform count(*) from public.user_moderation_listing_snapshots;

  foreach v_statement in array v_statements loop
    v_denied := false;
    begin
      execute v_statement;
    exception when insufficient_privilege then
      v_denied := true;
    end;
    if not v_denied then
      raise exception 'service_role unexpectedly performed a direct moderation-table write: %',v_statement;
    end if;
  end loop;
end;
$service_role_write$;

do $moderation_behavior$
declare
  v_admin uuid := 'a1000000-0000-4000-8000-000000000001';
  v_target uuid := 'a2000000-0000-4000-8000-000000000002';
  v_ban_target uuid := 'a3000000-0000-4000-8000-000000000003';
  v_operation uuid := 'c2000000-0000-4000-8000-000000000002';
  v_result jsonb;
begin
  -- A non-admin actor and an administrator target are both rejected.
  begin
    perform public.acquire_user_moderation_lock(v_target, v_ban_target, 'ban',
      'd1000000-0000-4000-8000-000000000001');
    raise exception 'A non-admin actor unexpectedly acquired a moderation lock';
  exception when sqlstate '42501' then null;
  end;

  begin
    perform public.acquire_user_moderation_lock(v_admin, v_admin, 'ban',
      'd1000000-0000-4000-8000-000000000002');
    raise exception 'An administrator target was unexpectedly accepted';
  exception when sqlstate '42501' then null;
  end;

  -- Suspend atomically: event, current state, listing snapshots, listing pause and audit.
  v_result := public.acquire_user_moderation_lock(v_admin,v_target,'suspend',v_operation);
  if coalesce((v_result->>'acquired')::boolean,false) is not true then
    raise exception 'Initial moderation lock was not acquired: %',v_result;
  end if;

  v_result := public.apply_user_moderation(v_admin,v_target,'suspend','Disposable lifecycle test',24,v_operation);
  if v_result->>'status' <> 'suspended' or (v_result->>'listings_paused')::integer <> 2 then
    raise exception 'Suspend result did not match expected state/listing count: %',v_result;
  end if;
  if (select count(*) from public.user_moderation_events
      where operation_id=v_operation and action='suspend') <> 1
     or (select count(*) from public.user_moderation_listing_snapshots
         where suspension_event_id=(select current_event_id from public.user_moderation where user_id=v_target)) <> 2
     or (select count(*) from public.listings where user_id=v_target and status='hidden') <> 2
     or (select count(*) from public.admin_audit_logs where target_user_id=v_target and action='account_suspended') <> 1 then
    raise exception 'Suspend did not atomically persist event, snapshots, listing pause and audit';
  end if;

  -- Same operation ID is idempotent and does not create another successful event.
  v_result := public.apply_user_moderation(v_admin,v_target,'suspend','Disposable lifecycle test',24,v_operation);
  if coalesce((v_result->>'idempotent')::boolean,false) is not true
     or (select count(*) from public.user_moderation_events
         where operation_id=v_operation and action='suspend') <> 1 then
    raise exception 'Duplicate moderation operation was not idempotent: %',v_result;
  end if;

  if public.release_user_moderation_lock(v_admin,v_target,v_operation) is not true then
    raise exception 'Suspend operation lock was not released';
  end if;
end;
$moderation_behavior$;

commit;

-- Model a seller edit in a later transaction. The normal updated_at trigger
-- now records a timestamp newer than the snapshot's pause timestamp.
begin;
update public.listings
set description='Changed while the account was suspended'
where id='b2000000-0000-4000-8000-000000000003';
commit;

begin;
set local role service_role;

do $$
declare
  v_admin uuid := 'a1000000-0000-4000-8000-000000000001';
  v_target uuid := 'a2000000-0000-4000-8000-000000000002';
  v_ban_target uuid := 'a3000000-0000-4000-8000-000000000003';
  v_restore_operation uuid := 'c2000000-0000-4000-8000-000000000003';
  v_ban_operation uuid := 'c3000000-0000-4000-8000-000000000003';
  v_result jsonb;
  v_blocked boolean := false;
begin
  -- A listing edited after pause must not be reactivated by restore.
  v_result := public.acquire_user_moderation_lock(v_admin,v_target,'restore',v_restore_operation);
  if coalesce((v_result->>'acquired')::boolean,false) is not true then
    raise exception 'Restore lock was not acquired: %',v_result;
  end if;
  v_result := public.apply_user_moderation(v_admin,v_target,'restore',null,null,v_restore_operation);
  if v_result->>'status' <> 'active'
     or (v_result->>'listings_restored')::integer <> 1
     or (v_result->>'listings_skipped')::integer <> 1 then
    raise exception 'Restore did not preserve the modified-listing skip: %',v_result;
  end if;
  if (select status from public.listings where id='b2000000-0000-4000-8000-000000000002') <> 'active'
     or (select status from public.listings where id='b2000000-0000-4000-8000-000000000003') <> 'hidden'
     or (select restore_outcome from public.user_moderation_listing_snapshots
         where listing_id='b2000000-0000-4000-8000-000000000003') <> 'modified_after_pause'
     or (select status from public.user_moderation where user_id=v_target) <> 'active' then
    raise exception 'Restore reactivated an ineligible listing or failed to restore current state';
  end if;
  perform public.release_user_moderation_lock(v_admin,v_target,v_restore_operation);

  -- A permanent ban pauses active listings and the activation trigger blocks reactivation.
  v_result := public.acquire_user_moderation_lock(v_admin,v_ban_target,'ban',v_ban_operation);
  if coalesce((v_result->>'acquired')::boolean,false) is not true then
    raise exception 'Ban lock was not acquired: %',v_result;
  end if;
  v_result := public.apply_user_moderation(v_admin,v_ban_target,'ban','Disposable ban test',null,v_ban_operation);
  if v_result->>'status' <> 'permanently_banned'
     or (select status from public.listings where id='b3000000-0000-4000-8000-000000000003') <> 'hidden' then
    raise exception 'Permanent ban did not pause the target listing: %',v_result;
  end if;
  begin
    update public.listings set status='active'
    where id='b3000000-0000-4000-8000-000000000003';
  exception when sqlstate '42501' then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'Suspended-listing activation guard allowed a permanently banned seller';
  end if;
  perform public.release_user_moderation_lock(v_admin,v_ban_target,v_ban_operation);

  -- Original operation age gate: an old needs_reconciliation lock is claimable.
  v_result := public.begin_user_moderation_reconciliation(
    v_admin,
    'a4000000-0000-4000-8000-000000000004',
    'c4000000-0000-4000-8000-000000000004',
    true
  );
  if v_result->>'state' <> 'reconciling' then
    raise exception 'Stale original operation was not claimed: %',v_result;
  end if;
  perform public.service_record_moderation_reconciliation_audit(
    v_admin,
    'a4000000-0000-4000-8000-000000000004',
    'c4000000-0000-4000-8000-000000000004',
    'active'
  );
  if public.finish_user_moderation_reconciliation(
    v_admin,'a4000000-0000-4000-8000-000000000004',
    'c4000000-0000-4000-8000-000000000004'
  ) is not true then
    raise exception 'Reconciled operation lock was not cleared';
  end if;

  -- Interrupted recovery can be reclaimed only after its own updated_at is stale.
  v_result := public.begin_user_moderation_reconciliation(
    v_admin,
    'a5000000-0000-4000-8000-000000000005',
    'c5000000-0000-4000-8000-000000000005',
    true
  );
  if v_result->>'state' <> 'reconciling' then
    raise exception 'Stale interrupted recovery was not reclaimed: %',v_result;
  end if;
  perform public.service_record_moderation_reconciliation_audit(
    v_admin,
    'a5000000-0000-4000-8000-000000000005',
    'c5000000-0000-4000-8000-000000000005',
    'active'
  );
  perform public.finish_user_moderation_reconciliation(
    v_admin,'a5000000-0000-4000-8000-000000000005',
    'c5000000-0000-4000-8000-000000000005'
  );

  -- A recent needs_reconciliation lock is rejected.
  v_blocked := false;
  begin
    perform public.begin_user_moderation_reconciliation(
      v_admin,
      'a6000000-0000-4000-8000-000000000006',
      'c6000000-0000-4000-8000-000000000006',
      true
    );
  exception when sqlstate '55000' then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'A recent moderation operation was incorrectly claimable for recovery';
  end if;
end;
$$;

reset role;

-- Admin-hidden listings must not be reactivated or unmarked by their seller.
-- Prove the seller has the UPDATE privileges needed to reach the trigger, so
-- the negative assertions cannot pass merely because of a missing column grant.
do $moderation_hidden_privileges$
begin
  if not has_column_privilege('authenticated','public.listings','status','UPDATE')
     or not has_column_privilege('authenticated','public.listings','details','UPDATE') then
    raise exception 'Seller listing UPDATE column privileges are missing; moderation trigger test would be inconclusive';
  end if;
end;
$moderation_hidden_privileges$;
-- Only the audited administrator RPC may restore this lifecycle state.
set local role authenticated;
set local request.jwt.claim.sub = 'a1000000-0000-4000-8000-000000000001';
select public.admin_moderate_listing(
  'b2000000-0000-4000-8000-000000000002',
  'hidden'
);
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'a2000000-0000-4000-8000-000000000002';
do $moderation_hidden_guard$
declare
  v_blocked boolean := false;
begin
  begin
    update public.listings
    set status='active'
    where id='b2000000-0000-4000-8000-000000000002';
  exception when sqlstate '42501' then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'Seller reactivated an administrator-hidden listing';
  end if;

  v_blocked := false;
  begin
    update public.listings
    set details=coalesce(details,'{}'::jsonb) - '_moderationHidden'
    where id='b2000000-0000-4000-8000-000000000002';
  exception when sqlstate '42501' then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'Seller removed the administrator moderation marker';
  end if;

  if (select status from public.listings where id='b2000000-0000-4000-8000-000000000002') <> 'hidden'
     or (select details->>'_moderationHidden' from public.listings where id='b2000000-0000-4000-8000-000000000002') is distinct from 'true' then
    raise exception 'Rejected seller updates changed the administrator-hidden listing';
  end if;
end;
$moderation_hidden_guard$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'a1000000-0000-4000-8000-000000000001';
select public.admin_moderate_listing(
  'b2000000-0000-4000-8000-000000000002',
  'active'
);
reset role;

do $moderation_hidden_restore$
begin
  if (select status from public.listings where id='b2000000-0000-4000-8000-000000000002') <> 'active'
     or coalesce((select details->>'_moderationHidden' from public.listings where id='b2000000-0000-4000-8000-000000000002'),'false') = 'true' then
    raise exception 'Administrator restore did not clear the moderation marker and reactivate the listing';
  end if;
end;
$moderation_hidden_restore$;

-- Remove only the synthetic fixtures. Disable immutable audit/history triggers
-- in this disposable CI database so the fixture teardown does not test a
-- production-facing deletion path.
set local session_replication_role = replica;
delete from public.admin_audit_logs
where admin_id='a1000000-0000-4000-8000-000000000001'
   or target_user_id in (
     'a2000000-0000-4000-8000-000000000002',
     'a3000000-0000-4000-8000-000000000003'
   );
delete from public.user_moderation
where user_id in (
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003'
);
delete from public.user_moderation_listing_snapshots
where seller_id in (
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003'
);
delete from public.user_moderation_events
where target_user_id in (
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003'
) and action='restore';
delete from public.user_moderation_events
where target_user_id in (
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003'
);
delete from public.user_moderation_operation_locks
where target_user_id in (
  'a4000000-0000-4000-8000-000000000004',
  'a5000000-0000-4000-8000-000000000005',
  'a6000000-0000-4000-8000-000000000006'
);
delete from public.listings
where id in (
  'b2000000-0000-4000-8000-000000000002',
  'b2000000-0000-4000-8000-000000000003',
  'b3000000-0000-4000-8000-000000000003'
);
delete from public.profiles
where id in (
  'a1000000-0000-4000-8000-000000000001',
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003',
  'a4000000-0000-4000-8000-000000000004',
  'a5000000-0000-4000-8000-000000000005',
  'a6000000-0000-4000-8000-000000000006'
);
delete from public.admin_users where user_id='a1000000-0000-4000-8000-000000000001';
delete from auth.users where id in (
  'a1000000-0000-4000-8000-000000000001',
  'a2000000-0000-4000-8000-000000000002',
  'a3000000-0000-4000-8000-000000000003',
  'a4000000-0000-4000-8000-000000000004',
  'a5000000-0000-4000-8000-000000000005',
  'a6000000-0000-4000-8000-000000000006'
);
set local session_replication_role = origin;

commit;
