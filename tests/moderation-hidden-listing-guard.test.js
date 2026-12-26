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
const normalized = guard.replace(/\s+/g, " ").toLowerCase();

test("moderation-hidden state is enforced by a database trigger, not only by the UI", () => {
  assert.ok(normalized.includes("create trigger listings_guard_moderation_hidden_state"));
  assert.ok(normalized.includes("before insert or update of status, details on public.listings"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
});

test("only an authenticated administrator can set or clear the moderation-hidden marker", () => {
  assert.ok(normalized.includes("auth.uid()"));
  assert.ok(normalized.includes("from public.admin_users"));
  assert.ok(normalized.includes("only administrators can mark a listing as moderation-hidden"));
  assert.ok(normalized.includes("new.details ->> '_moderationhidden'"));
  assert.ok(normalized.includes("old.details ->> '_moderationhidden'"));
  assert.ok(normalized.includes("new.status = 'active' or not v_is_moderation_hidden"));
  assert.ok(normalized.includes("revoke all on function public.guard_moderation_hidden_listing_state() from public, anon, authenticated"));
});

test("admin moderation RPC remains able to hide and restore listings with an audit log", () => {
  const start = adminModeration.indexOf("function public.admin_moderate_listing(");
  const end = adminModeration.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "admin moderation function is present");
  const body = adminModeration.slice(start, end);
  assert.ok(body.includes("auth.uid()"));
  assert.ok(body.includes("public.admin_users"));
  assert.ok(body.includes("'_moderationHidden',true"));
  assert.ok(body.includes("v_details := v_details - '_moderationHidden'"));
  assert.ok(body.includes("insert into public.admin_audit_logs"));
});
