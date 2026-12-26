import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227030000_sync_profile_email_verification_from_auth.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("email verification sync is triggered by Auth email confirmation changes, independently of phone updates", () => {
  assert.ok(normalized.includes("after update of email_confirmed_at on auth.users"));
  assert.ok(normalized.includes("old.email_confirmed_at is distinct from new.email_confirmed_at"));
  assert.ok(!normalized.includes("phone_confirmed_at"));
});

test("email confirmation and reversal both synchronize the profile trust flag", () => {
  assert.ok(normalized.includes("set email_verified = (new.email_confirmed_at is not null)"));
  assert.ok(normalized.includes("where id = new.id"));
});

test("Auth sync trigger function is hardened and not directly executable by browser roles", () => {
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("alter function public.sync_profile_email_verification() owner to postgres"));
  assert.ok(normalized.includes("revoke all on function public.sync_profile_email_verification() from public, anon, authenticated, service_role"));
});

test("migration replaces the trigger idempotently without changing Auth user creation", () => {
  assert.ok(normalized.includes("drop trigger if exists sync_profile_email_verification on auth.users"));
  assert.ok(normalized.includes("create trigger sync_profile_email_verification"));
  assert.ok(!normalized.includes("drop trigger if exists on_auth_user_created"));
});
