import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const functionSource = await readFile(
  new URL("../supabase/functions/moderate-user/index.ts", import.meta.url),
  "utf8",
);
const dashboardSource = await readFile(
  new URL("../src/AdminDashboard.jsx", import.meta.url),
  "utf8",
);
const migrationSource = await readFile(
  new URL("../supabase/migrations/20261211000000_moderation_operation_lock.sql", import.meta.url),
  "utf8",
);

const recoveryMigrationSource = await readFile(
  new URL("../supabase/migrations/20261212000000_expired_suspension_recovery.sql", import.meta.url),
  "utf8",
);

const lockRecoveryMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213000000_moderation_lock_recovery.sql", import.meta.url),
  "utf8",
);

const atomicListingMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213020100_atomic_admin_listing_moderation.sql", import.meta.url),
  "utf8",
);

const atomicReportMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213020200_atomic_admin_report_review.sql", import.meta.url),
  "utf8",
);

const adminAclMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213020300_admin_users_acl_hardening.sql", import.meta.url),
  "utf8",
);

const sellerVerificationMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213080000_seller_verification_access_hardening.sql", import.meta.url),
  "utf8",
);
const moderationPreflightSource = await readFile(
  new URL("../supabase/verify-moderation-live-catalog.readonly.sql", import.meta.url),
  "utf8",
);

test("admin report and risk-flag decisions atomically write audit entries", () => {
  for (const [name,signature] of [
    ["user report","admin_update_user_report(uuid,text)"],
    ["listing report","admin_update_listing_report(uuid,text)"],
    ["risk flag","admin_review_listing_risk_flag(uuid,text,text)"],
  ]) {
    assert.ok(atomicReportMigrationSource.includes(`revoke all on function public.${signature}`));
    assert.ok(atomicReportMigrationSource.includes(`to authenticated;`));
  }
  for (const table of ["public.user_reports","public.listing_reports","public.listing_risk_flags"]) {
    assert.ok(atomicReportMigrationSource.includes(`from ${table}`), `${table} must be read and locked by its RPC`);
  }
  assert.equal((atomicReportMigrationSource.match(/insert into public\.admin_audit_logs/g) || []).length, 3);
  assert.equal((atomicReportMigrationSource.match(/for update/g) || []).length, 3);
  for (const rpc of ["admin_update_user_report","admin_update_listing_report","admin_review_listing_risk_flag"]) {
    const start = dashboardSource.indexOf(`supabase.rpc("${rpc}"`);
    assert.ok(start >= 0, `dashboard must call ${rpc}`);
  }
  for (const handlerName of ["async function updateReport","async function updateListingReport","async function reviewRiskFlag"]) {
    const start = dashboardSource.indexOf(handlerName);
    const end = dashboardSource.indexOf("\n  async function ", start + handlerName.length);
    const handler = dashboardSource.slice(start, end < 0 ? undefined : end);
    assert.doesNotMatch(handler, /from\("(user_reports|listing_reports|listing_risk_flags|admin_audit_logs)"\)\s*\.(update|insert)/);
  }
});

test("admin listing moderation and its audit event are one authenticated transaction", () => {
  assert.match(atomicListingMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(atomicListingMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(atomicListingMigrationSource, /select \* into v_listing[\s\S]*for update/);
  assert.match(atomicListingMigrationSource, /expires_at <= pg_catalog\.now\(\)/);
  const updateIndex = atomicListingMigrationSource.indexOf("update public.listings");
  const auditIndex = atomicListingMigrationSource.indexOf("insert into public.admin_audit_logs");
  assert.ok(updateIndex >= 0 && auditIndex > updateIndex, "audit insert must follow the guarded listing update in the same RPC");
  assert.match(atomicListingMigrationSource, /revoke all on function public\.admin_moderate_listing\(uuid,text\)[\s\S]*from public, anon, service_role/);
  assert.match(atomicListingMigrationSource, /grant execute on function public\.admin_moderate_listing\(uuid,text\)[\s\S]*to authenticated/);
  const handlerStart = dashboardSource.indexOf("async function moderateListing");
  const handlerEnd = dashboardSource.indexOf("async function openVerificationDocument", handlerStart);
  const handler = dashboardSource.slice(handlerStart, handlerEnd);
  assert.match(handler, /supabase\.rpc\([\s\S]*admin_moderate_listing/);
  assert.doesNotMatch(handler, /from\("admin_audit_logs"\)/);
  assert.doesNotMatch(handler, /from\("listings"\)\s*\.update/);
});

test("moderation acquires the durable per-target lock before any Auth ban update", () => {
  const acquire = functionSource.indexOf('"acquire_user_moderation_lock"');
  const authUpdate = functionSource.indexOf("auth.admin.updateUserById", acquire);
  assert.notEqual(acquire, -1, "Edge Function must acquire a durable lock");
  assert.notEqual(authUpdate, -1, "Edge Function must update Supabase Auth");
  assert.ok(acquire < authUpdate, "lock acquisition must precede Auth side effects");
});

test("uncertain moderation outcomes retain the lock for manual reconciliation", () => {
  assert.match(functionSource, /mark_user_moderation_reconciliation/);
  assert.match(functionSource, /database_rpc_outcome_uncertain/);
  assert.match(functionSource, /auth_update_uncertain/);
  assert.match(functionSource, /lockHeld && activeAdminId/);
});

test("database transition requires the exact matching operation lock", () => {
  assert.match(migrationSource, /target_user_id=p_target_user_id[\s\S]*operation_id=p_operation_id[\s\S]*admin_id=p_admin_id[\s\S]*action=p_action[\s\S]*state='in_progress'/);
  assert.match(migrationSource, /apply_user_moderation_unlocked/);
  assert.match(migrationSource, /revoke all on function public\.apply_user_moderation_unlocked[\s\S]*service_role/);
});

test("operation locks are non-expiring and fail closed until explicitly resolved", () => {
  assert.match(migrationSource, /state text not null default 'in_progress'/);
  assert.doesNotMatch(migrationSource, /lease_expires_at|expires_at/);
  assert.match(migrationSource, /needs_reconciliation/);
});

test("expired suspensions can be renewed without orphaning old listing snapshots", () => {
  assert.match(recoveryMigrationSource, /v_state\.suspended_until > v_now then/);
  assert.match(recoveryMigrationSource, /v_state\.suspended_until <= v_now[\s\S]*p_action in \('suspend','ban'\)/);
  assert.match(recoveryMigrationSource, /v_paused_count := v_paused_count \+ v_total_snapshots/);
  assert.match(recoveryMigrationSource, /s\.restored_at is null[\s\S]*on conflict do nothing/);
});

test("expired-suspension carry-forward does not overwrite old listing edit baselines", () => {
  assert.match(recoveryMigrationSource, /and s\.listing_id = any\(v_listing_ids\)/);
});

test("permanent ban after suspension expiry also captures newly active listings", () => {
  assert.match(recoveryMigrationSource, /and v_state\.suspended_until > v_now and v_state\.current_event_id is not null/);
  assert.match(recoveryMigrationSource, /elsif v_has_state and v_state\.status = 'suspended'[\s\S]*v_state\.suspended_until <= v_now[\s\S]*p_action in \('suspend','ban'\)/);
});

test("re-suspension deduplicates previously snapshotted listings without resetting their baseline", () => {
  assert.match(recoveryMigrationSource, /on conflict do nothing/);
  assert.match(recoveryMigrationSource, /prior\.suspension_event_id = v_state\.current_event_id[\s\S]*prior\.listing_id = active\.listing_id/);
  assert.match(recoveryMigrationSource, /prior\.suspension_event_id = v_suspension_event_id[\s\S]*prior\.listing_id = s\.listing_id/);
});

test("moderation lock recovery requires an explicit no-active-request confirmation", () => {
  assert.match(lockRecoveryMigrationSource, /p_confirm_no_active_request is distinct from true/);
  assert.match(lockRecoveryMigrationSource, /state='reconciling'/);
  assert.match(lockRecoveryMigrationSource, /state in \('in_progress','needs_reconciliation'\)/);
});

test("recovery marker RPC is service-role-only, not callable by browser roles", () => {
  assert.ok(lockRecoveryMigrationSource.includes(
    "revoke all on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text)"
  ));
  assert.ok(lockRecoveryMigrationSource.includes("from public,anon,authenticated;"));
  assert.ok(lockRecoveryMigrationSource.includes(
    "grant execute on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text) to service_role;"
  ));
});

test("trigger-only SECURITY DEFINER functions cannot be called through the Data API", () => {
  for (const signature of [
    "handle_new_user()",
    "rls_auto_enable()",
    "sync_profile_phone_verification()",
    "sync_seller_identity_verification()",
  ]) {
    assert.ok(
      lockRecoveryMigrationSource.includes(
        `revoke all on function public.${signature} from public, anon, authenticated, service_role;`
      ),
      `trigger-only function ${signature} must not be an exposed RPC`,
    );
  }
});

test("moderation transition row-locks the operation before recovery can claim it", () => {
  assert.match(lockRecoveryMigrationSource, /where l\.target_user_id=p_target_user_id[\s\S]*for update/);
  assert.match(lockRecoveryMigrationSource, /v_lock\.state <> 'in_progress'/);
});

test("only the exact reconciling operation can be cleared", () => {
  assert.match(lockRecoveryMigrationSource, /operation_id=p_operation_id[\s\S]*admin_id=p_admin_id[\s\S]*state='reconciling'/);
  assert.match(lockRecoveryMigrationSource, /finish_user_moderation_reconciliation/);
});

test("recovery aligns Auth with database state and verifies the result before releasing", () => {
  const recoveryStart = functionSource.indexOf('"begin_user_moderation_reconciliation"');
  const authUpdate = functionSource.indexOf("auth.admin.updateUserById", recoveryStart);
  const authVerify = functionSource.indexOf("auth.admin.getUserById", authUpdate);
  const release = functionSource.indexOf('"finish_user_moderation_reconciliation"', authVerify);
  assert.ok(recoveryStart >= 0 && authUpdate > recoveryStart);
  assert.ok(authVerify > authUpdate && release > authVerify);
  assert.match(functionSource, /recovery_auth_state_verification_failed/);
});

test("admin dashboard warns before recovering and only sends the selected operation ID", () => {
  assert.match(dashboardSource, /original moderation request has completely stopped/);
  assert.match(dashboardSource, /confirm_no_active_request: true/);
  assert.match(dashboardSource, /operation_id: lock\.operation_id/);
});

test("admin allowlist is read-only to browser roles and scoped to the signed-in admin", () => {
  assert.match(adminAclMigrationSource, /alter table public\.admin_users enable row level security/);
  assert.match(adminAclMigrationSource, /revoke all privileges on table public\.admin_users from public, anon, authenticated/);
  assert.match(adminAclMigrationSource, /grant select on table public\.admin_users to authenticated/);
  assert.match(adminAclMigrationSource, /for select[\s\S]*to authenticated[\s\S]*using \(user_id = \(select auth\.uid\(\)\)\)/);
  assert.doesNotMatch(adminAclMigrationSource, /grant\s+(insert|update|delete|all)[\s\S]*to\s+(anon|authenticated)/i);
});


const atomicSupportMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213020400_atomic_admin_support_ticket.sql", import.meta.url),
  "utf8",
);

test("admin support-ticket updates and audit events are atomic", () => {
  assert.match(atomicSupportMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(atomicSupportMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(atomicSupportMigrationSource, /from public\.support_tickets t[\s\S]*for update/);
  assert.match(atomicSupportMigrationSource, /length\(p_admin_reply\) > 5000/);
  assert.match(atomicSupportMigrationSource, /update public\.support_tickets[\s\S]*insert into public\.admin_audit_logs/);
  assert.match(atomicSupportMigrationSource, /revoke all on function public\.admin_update_support_ticket\(uuid,text,boolean,text\)[\s\S]*from public, anon, service_role/);
  assert.match(atomicSupportMigrationSource, /grant execute on function public\.admin_update_support_ticket\(uuid,text,boolean,text\)[\s\S]*to authenticated/);
  const start = dashboardSource.indexOf("async function updateSupportTicket");
  const end = dashboardSource.indexOf("async function respondToSupportTicket", start);
  const handler = dashboardSource.slice(start, end);
  assert.match(handler, /supabase\.rpc\("admin_update_support_ticket"/);
  assert.doesNotMatch(handler, /from\("(support_tickets|admin_audit_logs)"\)\s*\.(update|insert)/);
});


const atomicVerificationMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213020500_atomic_admin_seller_verification.sql", import.meta.url),
  "utf8",
);

test("seller verification decisions and audit events are atomic", () => {
  assert.match(atomicVerificationMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(atomicVerificationMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(atomicVerificationMigrationSource, /from public\.seller_verification_requests r[\s\S]*for update/);
  assert.match(atomicVerificationMigrationSource, /v_request\.status <> 'pending'/);
  assert.match(atomicVerificationMigrationSource, /length\(coalesce\(v_note,''\)\) > 1000/);
  assert.match(atomicVerificationMigrationSource, /update public\.seller_verification_requests[\s\S]*insert into public\.admin_audit_logs/);
  assert.match(atomicVerificationMigrationSource, /revoke all on function public\.admin_review_seller_verification\(uuid,text,text\)[\s\S]*from public, anon, service_role/);
  assert.match(atomicVerificationMigrationSource, /grant execute on function public\.admin_review_seller_verification\(uuid,text,text\)[\s\S]*to authenticated/);
  const start = dashboardSource.indexOf("async function reviewVerificationRequest");
  const end = dashboardSource.indexOf("async function moderateAccount", start);
  const handler = dashboardSource.slice(start, end);
  assert.match(handler, /supabase\.rpc\("admin_review_seller_verification"/);
  assert.doesNotMatch(handler, /from\("admin_audit_logs"\)\s*\.insert/);
});


const atomicWarningMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213060000_atomic_admin_warning_record.sql", import.meta.url),
  "utf8",
);

test("admin warning records are authorized, report-bound, and written through the RPC", () => {
  assert.match(atomicWarningMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(atomicWarningMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(atomicWarningMigrationSource, /from public\.user_reports r[\s\S]*for update/);
  assert.match(atomicWarningMigrationSource, /length\(coalesce\(v_notes,''\)\) > 1000/);
  assert.match(atomicWarningMigrationSource, /insert into public\.admin_audit_logs/);
  assert.match(atomicWarningMigrationSource, /revoke all on function public\.admin_record_user_warning\(uuid,text\)[\s\S]*from public, anon, service_role/);
  assert.match(atomicWarningMigrationSource, /grant execute on function public\.admin_record_user_warning\(uuid,text\)[\s\S]*to authenticated/);
  const start = dashboardSource.indexOf("async function recordWarning");
  const end = dashboardSource.indexOf("const listingReasonLabel", start);
  const handler = dashboardSource.slice(start, end);
  assert.match(handler, /supabase\.rpc\("admin_record_user_warning"/);
  assert.doesNotMatch(handler, /from\("admin_audit_logs"\)\s*\.insert/);
  assert.match(handler, /enteredNotes === null/);
});


const auditIntegrityMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213070000_admin_audit_log_integrity.sql", import.meta.url),
  "utf8",
);

test("admin audit log is append-only and browser writes use verified RPCs", () => {
  assert.match(auditIntegrityMigrationSource, /revoke all privileges on table public\.admin_audit_logs[\s\S]*from public, anon, authenticated, service_role/);
  assert.match(auditIntegrityMigrationSource, /grant select on table public\.admin_audit_logs to authenticated/);
  assert.match(auditIntegrityMigrationSource, /drop policy if exists "Admins can create moderation audit logs"/);
  assert.match(auditIntegrityMigrationSource, /before update or delete on public\.admin_audit_logs/);
  assert.match(auditIntegrityMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(auditIntegrityMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(auditIntegrityMigrationSource, /from public\.user_reports r[\s\S]*for update/);
  assert.match(auditIntegrityMigrationSource, /insert into public\.admin_audit_logs/);
  assert.match(auditIntegrityMigrationSource, /grant execute on function public\.admin_record_report_evidence_view\(uuid\)[\s\S]*to authenticated/);
  assert.match(dashboardSource, /supabase\.rpc\("admin_record_report_evidence_view"/);
});


const sellerVerificationAccessMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213080000_seller_verification_access_hardening.sql", import.meta.url),
  "utf8",
);

test("seller verification requests expose only submit/read grants and secure document cleanup", () => {
  assert.match(sellerVerificationAccessMigrationSource, /revoke all privileges on table public\.seller_verification_requests[\s\S]*from public, anon, authenticated, service_role/);
  assert.match(sellerVerificationAccessMigrationSource, /grant select on table public\.seller_verification_requests to authenticated/);
  assert.match(sellerVerificationAccessMigrationSource, /grant insert \(user_id, document_path, document_type\)[\s\S]*to authenticated/);
  assert.doesNotMatch(sellerVerificationAccessMigrationSource, /grant insert on table public\.seller_verification_requests/);
  assert.match(sellerVerificationAccessMigrationSource, /create policy "Admins can view seller verification requests"[\s\S]*for select to authenticated[\s\S]*public\.admin_users/);
  assert.match(sellerVerificationAccessMigrationSource, /create policy "Users can view their own seller verification requests"[\s\S]*for select to authenticated[\s\S]*user_id = \(select auth\.uid\(\)\)/);
  assert.match(sellerVerificationAccessMigrationSource, /drop policy if exists "Admins can review seller verification requests"/);
  assert.match(sellerVerificationAccessMigrationSource, /v_admin_id uuid := auth\.uid\(\)/);
  assert.match(sellerVerificationAccessMigrationSource, /from public\.admin_users a where a\.user_id = v_admin_id/);
  assert.match(sellerVerificationAccessMigrationSource, /from public\.seller_verification_requests r[\s\S]*for update/);
  assert.match(sellerVerificationAccessMigrationSource, /v_request\.document_path is distinct from p_expected_document_path/);
  assert.match(sellerVerificationAccessMigrationSource, /set document_path = null/);
  assert.match(sellerVerificationAccessMigrationSource, /seller_verification_document_deleted/);
  assert.match(sellerVerificationAccessMigrationSource, /grant execute on function public\.admin_clear_seller_verification_document\(uuid,text\)[\s\S]*to authenticated/);
  assert.match(dashboardSource, /supabase\.rpc\("admin_clear_seller_verification_document"/);
  assert.doesNotMatch(dashboardSource, /from\("seller_verification_requests"\)\s*\.update/);
});


const serviceAuditMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213090000_service_moderation_audit_rpc.sql", import.meta.url),
  "utf8",
);

test("service-role moderation reconciliation uses a narrow state-checked audit RPC", () => {
  assert.match(serviceAuditMigrationSource, /from public\.admin_users a where a\.user_id = p_admin_id/);
  assert.match(serviceAuditMigrationSource, /reconciliation_admin_id = p_admin_id[\s\S]*state = 'reconciling'/);
  assert.match(serviceAuditMigrationSource, /insert into public\.admin_audit_logs/);
  assert.match(serviceAuditMigrationSource, /grant execute on function public\.service_record_moderation_reconciliation_audit\(uuid,uuid,uuid,text\)\s+to service_role/);
  assert.match(functionSource, /adminClient\.rpc\(\s*"service_record_moderation_reconciliation_audit"/);
  assert.doesNotMatch(functionSource, /from\("admin_audit_logs"\)\s*\.insert/);
});


const profileAccessMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213100000_profile_column_privilege_hardening.sql", import.meta.url),
  "utf8",
);

test("profile API grants expose only public fields and editable profile fields", () => {
  assert.match(profileAccessMigrationSource, /revoke all privileges on table public\.profiles\s+from public, anon, authenticated/);
  assert.match(profileAccessMigrationSource, /grant select \([\s\S]*identity_verified\s*\) on table public\.profiles to anon, authenticated/);
  assert.match(profileAccessMigrationSource, /grant update \(\s*display_name,\s*avatar_url,\s*bio,\s*location\s*\) on table public\.profiles to authenticated/);
  assert.match(profileAccessMigrationSource, /drop policy if exists "Users can insert their own profile"/);
  assert.match(profileAccessMigrationSource, /create trigger on_auth_user_created\s+after insert on auth\.users[\s\S]*execute function public\.handle_new_user/);
  assert.match(profileAccessMigrationSource, /create trigger sync_profile_email_verification\s+after update of email_confirmed_at on auth\.users/);
  assert.match(profileAccessMigrationSource, /create trigger sync_profile_phone_verification\s+after update of phone, phone_confirmed_at on auth\.users/);
  assert.match(profileAccessMigrationSource, /set email_verified = \(u\.email_confirmed_at is not null\)/);
});


const chatReportAccessMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213110000_chat_report_api_privilege_hardening.sql", import.meta.url),
  "utf8",
);

test("chat and report API grants are least-privilege and report decisions use audited RPCs", () => {
  assert.match(chatReportAccessMigrationSource, /revoke all privileges on table public\.conversations from public, anon, authenticated/);
  assert.match(chatReportAccessMigrationSource, /revoke all privileges on table public\.messages from public, anon, authenticated/);
  assert.match(chatReportAccessMigrationSource, /revoke all privileges on table public\.message_reactions from public, anon, authenticated/);
  assert.match(chatReportAccessMigrationSource, /revoke all privileges on table public\.user_reports from public, anon, authenticated/);
  assert.match(chatReportAccessMigrationSource, /revoke all privileges on table public\.listing_reports from public, anon, authenticated/);
  assert.match(chatReportAccessMigrationSource, /grant insert \(listing_id, buyer_id, seller_id\) on table public\.conversations to authenticated/);
  assert.match(chatReportAccessMigrationSource, /grant insert \(conversation_id, sender_id, body, image_url, audio_url, reply_to_id\)[\s\S]*to authenticated/);
  assert.match(chatReportAccessMigrationSource, /grant update \(read_at\) on table public\.messages to authenticated/);
  const messageUpdateGrants = [...chatReportAccessMigrationSource.matchAll(/grant update \(([^)]*)\) on table public\.messages/gi)].map((match) => match[1].trim());
  assert.deepEqual(messageUpdateGrants, ["read_at"]);
  assert.match(chatReportAccessMigrationSource, /grant insert \(message_id, user_id, reaction\)[\s\S]*to authenticated/);
  assert.match(chatReportAccessMigrationSource, /drop policy if exists "Admins can update user reports"/);
  assert.match(chatReportAccessMigrationSource, /drop policy if exists "Admins can update listing reports"/);
  assert.match(chatReportAccessMigrationSource, /grant select on table public\.user_reports to authenticated/);
  assert.match(chatReportAccessMigrationSource, /grant select on table public\.listing_reports to authenticated/);
  assert.match(dashboardSource, /supabase\.rpc\("admin_update_user_report"/);
  assert.match(dashboardSource, /supabase\.rpc\("admin_update_listing_report"/);
});

test("seller verification RLS lets applicants read their own status but not other applicants", async () => {
  assert.match(sellerVerificationMigrationSource, /create policy "Admins can view seller verification requests"[\s\S]*public\.admin_users/);
  assert.match(sellerVerificationMigrationSource, /create policy "Users can view their own seller verification requests"[\s\S]*user_id = \(select auth\.uid\(\)\)/);
  assert.match(sellerVerificationMigrationSource, /grant insert \(user_id, document_path, document_type\)[\s\S]*to authenticated/);
  assert.match(moderationPreflightSource, /'seller_verification_requests'/);
  const sellerProfile = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(sellerProfile, /from\("seller_verification_requests"\)\.select\("id,status,document_type,submitted_at,reviewed_at,admin_note"\)\.eq\("user_id", user\.id\)/);
});


test("moderation Edge Function restricts CORS to configured exact origins", () => {
  assert.ok(functionSource.includes('Deno.env.get("APP_ORIGINS")'));
  assert.ok(functionSource.includes('Deno.env.get("APP_ORIGIN")'));
  assert.ok(functionSource.includes('const reply = (status: number, body: Record<string, unknown>) => respond(status, body, origin);'));
  assert.ok(functionSource.includes('"Vary": "Origin"'));
  assert.ok(functionSource.includes('"Access-Control-Allow-Origin": allowed'));
  assert.equal(functionSource.includes('"Access-Control-Allow-Origin": "*"'), false);
  assert.ok(functionSource.includes("if (!origin) return null;"));
  assert.ok(functionSource.includes('if (req.method === "OPTIONS")'));
});

const reconciliationAuditMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213120000_admin_audit_reconciliation_action.sql", import.meta.url),
  "utf8",
);

test("manual moderation reconciliation can append its audit action", () => {
  assert.match(reconciliationAuditMigrationSource, /drop constraint if exists admin_audit_logs_action_check/);
  assert.match(reconciliationAuditMigrationSource, /'moderation_lock_reconciled'/);
  assert.match(reconciliationAuditMigrationSource, /add constraint admin_audit_logs_action_check/);
  assert.match(auditIntegrityMigrationSource, /before update or delete on public\.admin_audit_logs/);
});

const staleRecoveryGuardMigrationSource = await readFile(
  new URL("../supabase/migrations/20261213130000_require_stale_moderation_lock_for_recovery.sql", import.meta.url),
  "utf8",
);

test("manual moderation recovery cannot claim a lock during the Edge Function request window", () => {
  assert.match(staleRecoveryGuardMigrationSource, /p_confirm_no_active_request is distinct from true/);
  assert.match(staleRecoveryGuardMigrationSource, /acquired_at <= pg_catalog\.now\(\) - interval '180 seconds'/);
  assert.match(staleRecoveryGuardMigrationSource, /state in \('in_progress','needs_reconciliation'\)/);
  assert.match(staleRecoveryGuardMigrationSource, /Wait at least 3 minutes/);
  assert.match(staleRecoveryGuardMigrationSource, /revoke all on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)[\s\S]*from public,anon,authenticated/);
  assert.match(staleRecoveryGuardMigrationSource, /grant execute on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)[\s\S]*to service_role/);
});

test("unexpected recovery exceptions return the claimed lock to reconciliation state", () => {
  const recoveryStart = functionSource.indexOf('if (action === "reconcile")');
  const recoveryEnd = functionSource.indexOf("// A retry after a committed moderation event", recoveryStart);
  const recoverySource = functionSource.slice(recoveryStart, recoveryEnd);
  assert.ok(recoveryStart >= 0 && recoveryEnd > recoveryStart);
  assert.match(recoverySource, /lockHeld = true;[\s\S]*activeTargetUserId = targetUserId;[\s\S]*activeOperationId = operationId;/);
  assert.match(recoverySource, /lockHeld = false;[\s\S]*return reply\(200/);
  assert.match(functionSource, /if \(lockHeld && activeAdminId && activeTargetUserId && activeOperationId\)[\s\S]*retainForReconciliation\([\s\S]*"unexpected_edge_function_error"/);
});

test("restoration only reactivates unchanged, owned, hidden, unexpired listing snapshots", () => {
  assert.match(recoveryMigrationSource, /s\.suspension_event_id = v_suspension_event_id/);
  assert.match(recoveryMigrationSource, /s\.restored_at is null/);
  assert.match(recoveryMigrationSource, /l\.user_id = p_target_user_id/);
  assert.match(recoveryMigrationSource, /l\.status = 'hidden'/);
  assert.match(recoveryMigrationSource, /l\.updated_at is not distinct from s\.paused_updated_at/);
  assert.match(recoveryMigrationSource, /l\.expires_at is null or l\.expires_at > v_now/);
  assert.match(recoveryMigrationSource, /'owner_changed'[\s\S]*'status_changed'[\s\S]*'modified_after_pause'[\s\S]*'expired'/);
  assert.match(recoveryMigrationSource, /set restored_at=v_now,[\s\S]*restore_outcome=case/);
});
