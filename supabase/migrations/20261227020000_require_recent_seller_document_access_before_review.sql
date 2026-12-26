-- Record administrator access to the actual private seller-verification object.
-- Approval/rejection requires a recent access event for the same admin, request and path.
-- This is an access audit, not proof that a human read or understood the document.
begin;

create table if not exists public.seller_verification_document_accesses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.seller_verification_requests(id) on delete restrict,
  admin_id uuid not null references auth.users(id) on delete restrict,
  document_path text not null check (length(btrim(document_path)) > 0),
  accessed_at timestamptz not null default now()
);

create index if not exists seller_verification_document_access_recent_idx
  on public.seller_verification_document_accesses
  (request_id, admin_id, document_path, accessed_at desc);

alter table public.seller_verification_document_accesses enable row level security;
drop policy if exists "Admins view seller verification document access events"
  on public.seller_verification_document_accesses;
create policy "Admins view seller verification document access events"
  on public.seller_verification_document_accesses
  for select to authenticated
  using (exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  ));

revoke all on public.seller_verification_document_accesses
  from public, anon, authenticated, service_role;
grant select on public.seller_verification_document_accesses to authenticated;

create or replace function private.reject_seller_verification_access_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Seller verification document access events are append-only'
    using errcode = '42501';
end;
$function$;

drop trigger if exists seller_verification_document_accesses_immutable
  on public.seller_verification_document_accesses;
create trigger seller_verification_document_accesses_immutable
  before update or delete on public.seller_verification_document_accesses
  for each row execute function private.reject_seller_verification_access_mutation();

create or replace function public.admin_record_seller_verification_document_access(
  p_request_id uuid,
  p_expected_document_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
  v_accessed_at timestamptz := pg_catalog.clock_timestamp();
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_request_id is null or nullif(pg_catalog.btrim(p_expected_document_path), '') is null then
    raise exception 'A request ID and document path are required' using errcode = '22023';
  end if;

  select * into v_request
    from public.seller_verification_requests
   where id = p_request_id
   for share;

  if not found or v_request.status <> 'pending'
     or v_request.document_path is distinct from p_expected_document_path then
    raise exception 'The pending verification document reference has changed'
      using errcode = '40001';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'seller-verification'
      and o.name = p_expected_document_path
  ) then
    raise exception 'The private identity document does not exist'
      using errcode = 'P0002';
  end if;

  insert into public.seller_verification_document_accesses
    (request_id, admin_id, document_path, accessed_at)
  values
    (p_request_id, v_admin_id, p_expected_document_path, v_accessed_at);

  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id,
    'access_recorded', true,
    'accessed_at', v_accessed_at
  );
end;
$function$;

alter function public.admin_record_seller_verification_document_access(uuid, text)
  owner to postgres;
revoke all on function public.admin_record_seller_verification_document_access(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_record_seller_verification_document_access(uuid, text)
  to authenticated;

create or replace function public.admin_review_seller_verification(
  p_request_id uuid,
  p_status text,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_admin_note, '')), '');
  v_action text;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_request_id is null or p_status is null
     or p_status not in ('approved', 'rejected')
     or (p_status = 'rejected' and v_note is null)
     or pg_catalog.length(coalesce(v_note, '')) > 1000 then
    raise exception 'A valid verification decision and note are required'
      using errcode = '22023';
  end if;

  select * into v_request
    from public.seller_verification_requests
   where id = p_request_id
   for update;

  if not found then
    raise exception 'Verification request was not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Only pending verification requests can be reviewed'
      using errcode = '23514';
  end if;

  if nullif(pg_catalog.btrim(v_request.document_path), '') is null then
    raise exception 'An identity document must be attached before review'
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'seller-verification'
      and o.name = v_request.document_path
  ) then
    raise exception 'The private identity document no longer exists'
      using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.seller_verification_document_accesses a
    where a.request_id = p_request_id
      and a.admin_id = v_admin_id
      and a.document_path = v_request.document_path
      and a.accessed_at >= pg_catalog.clock_timestamp() - interval '15 minutes'
  ) then
    raise exception 'Open the current identity document before recording a decision'
      using errcode = '42501';
  end if;

  v_action := case
    when p_status = 'approved' then 'seller_identity_verified'
    else 'seller_identity_verification_rejected'
  end;

  update public.seller_verification_requests
     set status = p_status,
         reviewed_at = pg_catalog.now(),
         reviewed_by = v_admin_id,
         admin_note = v_note
   where id = p_request_id;

  insert into public.admin_audit_logs (admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_request.user_id,
    v_action,
    coalesce(v_note, 'Seller identity verification approved.')
  );

  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id,
    'user_id', v_request.user_id,
    'status', p_status,
    'document_path', v_request.document_path,
    'action', v_action
  );
end;
$function$;

alter function public.admin_review_seller_verification(uuid, text, text)
  owner to postgres;
revoke all on function public.admin_review_seller_verification(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.admin_review_seller_verification(uuid, text, text)
  to authenticated;

commit;
