import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227050000_make_admin_audit_logs_append_only.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("admin audit logs reject UPDATE and DELETE at the database layer", () => {
  assert.ok(normalized.includes("create or replace function private.reject_admin_audit_mutation()"));
  assert.ok(normalized.includes("raise exception 'admin audit logs are append-only'"));
  assert.ok(normalized.includes("before update or delete on public.admin_audit_logs"));
});

test("browser roles cannot directly insert, update, or delete audit events", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.admin_audit_logs from public, anon, authenticated"));
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes('drop policy if exists "admins can create moderation audit logs"'));
});

test("the immutable trigger function is hardened and owned by postgres", () => {
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("alter function private.reject_admin_audit_mutation() owner to postgres"));
  assert.ok(normalized.includes("revoke all on function private.reject_admin_audit_mutation() from public, anon, authenticated, service_role"));
});

test("existing SECURITY DEFINER RPCs can continue to append audit events", () => {
  assert.ok(normalized.includes("before update or delete"));
  assert.ok(!normalized.includes("revoke insert on table public.admin_audit_logs from postgres"));
});
