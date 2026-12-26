-- READ-ONLY production/staging schema parity snapshot.
-- Run separately against each Supabase project. This script performs SELECTs only.

with checks as (
  select 'migration_count'::text as check_name, count(*)::text as observed_value
  from supabase_migrations.schema_migrations
  union all
  select 'latest_migration_version', coalesce(max(version)::text, 'none')
  from supabase_migrations.schema_migrations
  union all
  select 'user_reports.message_id', exists(
    select 1 from information_schema.columns
    where table_schema='public' and table_name='user_reports' and column_name='message_id'
  )::text
  union all
  select 'user_reports_reporter_message_unique', exists(
    select 1 from pg_indexes
    where schemaname='public' and tablename='user_reports'
      and indexname='user_reports_reporter_message_unique'
  )::text
  union all
  select 'strict_message_report_insert_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='user_reports'
      and policyname='Users can submit reports about chat participants'
      and coalesce(with_check,'') ilike '%message_id%'
  )::text
  union all
  select 'messages_read_at_insert_guard', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='messages' and cmd='INSERT'
      and coalesce(with_check,'') ilike '%read_at%'
  )::text
  union all
  select 'messages_realtime', exists(
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='messages'
  )::text
  union all
  select 'conversations_realtime', exists(
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='conversations'
  )::text
  union all
  select 'admin_rpc_count', count(*)::text
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'admin\_%' escape '\'
  union all
  select 'admin_record_report_evidence_view', exists(
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='admin_record_report_evidence_view'
  )::text
  union all
  select 'jobs_employer_attestation_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='public.listings'::regclass and not tgisinternal
      and tgname='listings_require_jobs_employer_attestation'
  )::text
  union all
  select 'moderation_operation_locks', exists(
    select 1 from information_schema.tables
    where table_schema='public' and table_name='user_moderation_operation_locks'
  )::text
  union all
  select 'moderation_events', exists(
    select 1 from information_schema.tables
    where table_schema='public' and table_name='user_moderation_events'
  )::text
  union all
  select 'moderation_listing_snapshots', exists(
    select 1 from information_schema.tables
    where table_schema='public' and table_name='user_moderation_listing_snapshots'
  )::text
  union all
  select 'auth_user_profile_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='auth.users'::regclass and not tgisinternal and tgname ilike '%profile%'
  )::text
  union all
  select 'auth_user_email_sync_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='auth.users'::regclass and not tgisinternal and tgname ilike '%email%'
  )::text
  union all
  select 'authenticated_profiles_insert', has_table_privilege(
    'authenticated','public.profiles','INSERT'
  )::text
  union all
  select 'authenticated_profiles_insert_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='profiles'
      and cmd='INSERT' and 'authenticated'=any(roles)
  )::text
  union all
  select 'authenticated_insert_profile_id', has_column_privilege(
    'authenticated','public.profiles','id','INSERT'
  )::text
  union all
  select 'authenticated_insert_profile_email_verified', has_column_privilege(
    'authenticated','public.profiles','email_verified','INSERT'
  )::text
  union all
  select 'authenticated_insert_profile_phone_verified', has_column_privilege(
    'authenticated','public.profiles','phone_verified','INSERT'
  )::text
  union all
  select 'authenticated_insert_profile_identity_verified', has_column_privilege(
    'authenticated','public.profiles','identity_verified','INSERT'
  )::text
  union all
  select 'authenticated_update_profile_email_verified', has_column_privilege(
    'authenticated','public.profiles','email_verified','UPDATE'
  )::text
  union all
  select 'authenticated_update_profile_phone_verified', has_column_privilege(
    'authenticated','public.profiles','phone_verified','UPDATE'
  )::text
  union all
  select 'authenticated_update_profile_identity_verified', has_column_privilege(
    'authenticated','public.profiles','identity_verified','UPDATE'
  )::text
  union all
  select 'listing_photo_guard_schema_function', exists(
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='listing_photo_guard' and p.proname='can_delete_unreferenced_listing_photo'
  )::text
  union all
  select 'listing_photo_reference_guard_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='public.listings'::regclass and not tgisinternal
      and tgname='guard_listing_photo_reference_changes'
  )::text
  union all
  select 'storage_unreferenced_listing_photo_delete_policy', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='Users delete unreferenced listing photos in their own folder'
      and coalesce(qual,'') ilike '%can_delete_unreferenced_listing_photo%'
  )::text
  union all
  select 'private.report_rate_limit_events', exists(
    select 1 from information_schema.tables
    where table_schema='private' and table_name='report_rate_limit_events'
  )::text
  union all
  select 'private.enforce_report_rate_limit', exists(
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname='enforce_report_rate_limit'
  )::text
  union all
  select 'search_public_listings_v2', exists(
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='search_public_listings_v2'
  )::text
  union all
  select 'listing_report_harassment_constraint', exists(
    select 1 from pg_constraint
    where conrelid='public.listing_reports'::regclass
      and pg_get_constraintdef(oid) ilike '%harassment%'
  )::text
  union all
  select 'unblocked_conversation_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='conversations'
      and policyname='Unblocked participants can view conversations'
  )::text
  union all
  select 'audited_admin_conversation_evidence_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='conversations'
      and policyname='Admins can investigate audited reported conversations'
      and coalesce(qual,'') ilike '%admin_audit_logs%'
      and coalesce(qual,'') ilike '%report_evidence_viewed%'
  )::text
  union all
  select 'audited_admin_message_evidence_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='messages'
      and policyname='Admins can review audited reported chat evidence'
      and coalesce(qual,'') ilike '%admin_audit_logs%'
      and coalesce(qual,'') ilike '%report_evidence_viewed%'
  )::text
  union all
  select 'direct_admin_listing_update_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='listings'
      and cmd='UPDATE' and coalesce(qual,'') ilike '%admin_users%'
  )::text
  union all
  select 'audit_immutable_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='public.admin_audit_logs'::regclass
      and not tgisinternal and tgname='admin_audit_logs_immutable'
  )::text
  union all
  select 'admin_direct_audit_insert_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='admin_audit_logs'
      and cmd='INSERT' and coalesce(with_check,'') ilike '%admin_users%'
  )::text
  union all
  select 'direct_admin_listing_report_update_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='listing_reports' and cmd='UPDATE'
  )::text
  union all
  select 'direct_admin_user_report_update_policy', exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='user_reports' and cmd='UPDATE'
  )::text
  union all
  select 'anon_private_schema_usage', has_schema_privilege('anon','private','USAGE')::text
  union all
  select 'authenticated_private_schema_usage', has_schema_privilege('authenticated','private','USAGE')::text
  union all
  select 'authenticated_insert_listing_id', has_column_privilege(
    'authenticated','public.listings','id','INSERT'
  )::text
  union all
  select 'authenticated_insert_listing_created_at', has_column_privilege(
    'authenticated','public.listings','created_at','INSERT'
  )::text
  union all
  select 'authenticated_insert_listing_updated_at', has_column_privilege(
    'authenticated','public.listings','updated_at','INSERT'
  )::text
  union all
  select 'authenticated_insert_listing_expires_at', has_column_privilege(
    'authenticated','public.listings','expires_at','INSERT'
  )::text
  union all
  select 'authenticated_update_listing_id', has_column_privilege(
    'authenticated','public.listings','id','UPDATE'
  )::text
  union all
  select 'authenticated_update_listing_created_at', has_column_privilege(
    'authenticated','public.listings','created_at','UPDATE'
  )::text
  union all
  select 'authenticated_update_listing_updated_at', has_column_privilege(
    'authenticated','public.listings','updated_at','UPDATE'
  )::text
  union all
  select 'authenticated_update_listing_expires_at', has_column_privilege(
    'authenticated','public.listings','expires_at','UPDATE'
  )::text
  union all
  select 'authenticated_update_user_reports', has_table_privilege(
    'authenticated','public.user_reports','UPDATE'
  )::text
  union all
  select 'authenticated_insert_user_reports', has_table_privilege(
    'authenticated','public.user_reports','INSERT'
  )::text
  union all
  select 'authenticated_delete_user_reports', has_table_privilege(
    'authenticated','public.user_reports','DELETE'
  )::text
  union all
  select 'authenticated_update_listing_reports', has_table_privilege(
    'authenticated','public.listing_reports','UPDATE'
  )::text
  union all
  select 'authenticated_insert_listing_reports', has_table_privilege(
    'authenticated','public.listing_reports','INSERT'
  )::text
  union all
  select 'authenticated_delete_listing_reports', has_table_privilege(
    'authenticated','public.listing_reports','DELETE'
  )::text
  union all
  select 'authenticated_update_admin_audit_logs', has_table_privilege(
    'authenticated','public.admin_audit_logs','UPDATE'
  )::text
  union all
  select 'authenticated_insert_admin_audit_logs', has_table_privilege(
    'authenticated','public.admin_audit_logs','INSERT'
  )::text
  union all
  select 'authenticated_delete_admin_audit_logs', has_table_privilege(
    'authenticated','public.admin_audit_logs','DELETE'
  )::text
  union all
  select 'authenticated_update_conversations', has_table_privilege(
    'authenticated','public.conversations','UPDATE'
  )::text
  union all
  select 'authenticated_delete_conversations', has_table_privilege(
    'authenticated','public.conversations','DELETE'
  )::text
  union all
  select 'authenticated_insert_messages', has_table_privilege(
    'authenticated','public.messages','INSERT'
  )::text
  union all
  select 'authenticated_update_messages', has_table_privilege(
    'authenticated','public.messages','UPDATE'
  )::text
  union all
  select 'authenticated_delete_messages', has_table_privilege(
    'authenticated','public.messages','DELETE'
  )::text
  union all
  select 'anon_select_user_contact_details', has_table_privilege(
    'anon','public.user_contact_details','SELECT'
  )::text
  union all
  select 'authenticated_insert_listing_reports_system_fields', (
    has_column_privilege('authenticated','public.listing_reports','id','INSERT')
    or has_column_privilege('authenticated','public.listing_reports','created_at','INSERT')
    or has_column_privilege('authenticated','public.listing_reports','status','INSERT')
  )::text
  union all
  select 'authenticated_update_listing_reports_status', has_column_privilege(
    'authenticated','public.listing_reports','status','UPDATE'
  )::text
  union all
  select 'authenticated_insert_listing_reports_reporter_fields', (
    has_column_privilege('authenticated','public.listing_reports','listing_id','INSERT')
    and has_column_privilege('authenticated','public.listing_reports','reporter_id','INSERT')
    and has_column_privilege('authenticated','public.listing_reports','reason','INSERT')
    and has_column_privilege('authenticated','public.listing_reports','details','INSERT')
  )::text
  union all
  select 'authenticated_insert_user_reports_system_fields', (
    has_column_privilege('authenticated','public.user_reports','id','INSERT')
    or has_column_privilege('authenticated','public.user_reports','created_at','INSERT')
    or has_column_privilege('authenticated','public.user_reports','status','INSERT')
  )::text
  union all
  select 'authenticated_update_user_reports_status', has_column_privilege(
    'authenticated','public.user_reports','status','UPDATE'
  )::text
  union all
  select 'authenticated_insert_user_reports_reporter_fields', (
    has_column_privilege('authenticated','public.user_reports','reporter_id','INSERT')
    and has_column_privilege('authenticated','public.user_reports','reported_user_id','INSERT')
    and has_column_privilege('authenticated','public.user_reports','conversation_id','INSERT')
    and has_column_privilege('authenticated','public.user_reports','reason','INSERT')
  )::text
  union all
  select 'authenticated_insert_user_reports_message_id', case
    when exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_reports' and column_name='message_id'
    )
    then has_column_privilege('authenticated','public.user_reports','message_id','INSERT')::text
    else 'not_applicable'
  end
  union all
  select 'admin_update_listing_report_rpc_exists', (
    to_regprocedure('public.admin_update_listing_report(uuid,text)') is not null
  )::text
  union all
  select 'authenticated_execute_admin_update_listing_report', case
    when to_regprocedure('public.admin_update_listing_report(uuid,text)') is null then 'false'
    else has_function_privilege('authenticated','public.admin_update_listing_report(uuid,text)','EXECUTE')::text
  end
  union all
  select 'anon_execute_admin_update_listing_report', case
    when to_regprocedure('public.admin_update_listing_report(uuid,text)') is null then 'false'
    else has_function_privilege('anon','public.admin_update_listing_report(uuid,text)','EXECUTE')::text
  end
  union all
  select 'admin_update_user_report_rpc_exists', (
    to_regprocedure('public.admin_update_user_report(uuid,text)') is not null
  )::text
  union all
  select 'authenticated_execute_admin_update_user_report', case
    when to_regprocedure('public.admin_update_user_report(uuid,text)') is null then 'false'
    else has_function_privilege('authenticated','public.admin_update_user_report(uuid,text)','EXECUTE')::text
  end
  union all
  select 'anon_execute_admin_update_user_report', case
    when to_regprocedure('public.admin_update_user_report(uuid,text)') is null then 'false'
    else has_function_privilege('anon','public.admin_update_user_report(uuid,text)','EXECUTE')::text
  end
  union all
  select 'report_rate_limit_listing_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='public.listing_reports'::regclass
      and tgname='enforce_report_rate_limit'
      and not tgisinternal
  )::text
  union all
  select 'report_rate_limit_user_trigger', exists(
    select 1 from pg_trigger
    where tgrelid='public.user_reports'::regclass
      and tgname='enforce_report_rate_limit'
      and not tgisinternal
  )::text
  union all
  select 'chat_audio_delete_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='DELETE'
      and coalesce(qual,'') ilike '%chat-audio%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_photos_delete_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='DELETE'
      and coalesce(qual,'') ilike '%chat-photos%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_audio_select_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='SELECT'
      and coalesce(qual,'') ilike '%chat-audio%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_photos_select_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='SELECT'
      and coalesce(qual,'') ilike '%chat-photos%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_audio_delete_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='DELETE'
      and coalesce(qual,'') ilike '%chat-audio%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_photos_delete_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='DELETE'
      and coalesce(qual,'') ilike '%chat-photos%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_audio_select_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='SELECT'
      and coalesce(qual,'') ilike '%chat-audio%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
  union all
  select 'chat_photos_select_reference_guard', exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects' and cmd='SELECT'
      and coalesce(qual,'') ilike '%chat-photos%'
      and (
        coalesce(qual,'') ilike '%messages%'
        or coalesce(qual,'') ilike '%message_id%'
        or coalesce(qual,'') ilike '%attachment%'
      )
  )::text
)
select check_name, observed_value
from checks
order by check_name;
