import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const guard = await readFile(
  new URL("../supabase/migrations/20261219025745_prevent_seller_reactivating_moderated_listings.sql", import.meta.url),
  "utf8",
);
const adminModeration = await readFile(
  new URL("../supabase/migrations/20261214200000_atomic_admin_moderation_decisions.sql", import.meta.url),
  "utf8",
);
const normalized = guard.replace(/\\s+/g, " ").toLowerCase();

test("moderation-hidden state is enforced by a database trigger, not only by the UI", () => {
  assert.match(normalized, /create trigger listings_guard_moderation_hidden_state/);
  assert.match(normalized, /before insert or update of status, details on public\\.listings/);
  assert.match(normalized, /security definer/);
  assert.match(normalized, /set search_path = ''/);
});

test("only an authenticated administrator can set or clear the moderation-hidden marker", () => {
  assert.match(normalized, /auth\\.uid\\(\\)/);
  assert.match(normalized, /from public\\.admin_users/);
  assert.match(normalized, /only administrators can mark a listing as moderation-hidden/);
  assert.match(normalized, /only administrators can mark a listing as moderation-hidden/);
  assert.match(normalized, /new\\.details ->> '_moderationhidden'/);
  assert.match(normalized, /old\\.details ->> '_moderationhidden'/);
  assert.match(normalized, /new\\.status = 'active' or not v_is_moderation_hidden/);
  assert.match(normalized, /revoke all on function public\\.guard_moderation_hidden_listing_state\\(\\) from public, anon, authenticated/);
});

test("admin moderation RPC remains able to hide and restore listings with an audit log", () => {
  const start = adminModeration.indexOf("function public.admin_moderate_listing(");
  const end = adminModeration.indexOf("$function$;", start);
  const body = adminModeration.slice(start, end);
  assert.match(body, /auth\\.uid\\(\\)/);
  assert.match(body, /public\\.admin_users/);
  assert.match(body, /'_moderationHidden',true/);
  assert.match(body, /v_details := v_details - '_moderationHidden'/);
  assert.match(body, /insert into public\\.admin_audit_logs/);
});
