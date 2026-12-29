import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("seller follows are private, owner-controlled and cannot target the same account", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261210020000_seller_follows.sql", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.seller_follows/);
  assert.match(migration, /unique \(follower_id, seller_id\)/);
  assert.match(migration, /check \(follower_id <> seller_id\)/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all privileges on table public\.seller_follows from public, anon, authenticated/);
  assert.match(migration, /auth\.uid\(\).*follower_id/s);
  assert.match(migration, /get_seller_follower_count/);
  assert.match(migration, /returns bigint[\s\S]*security definer[\s\S]*set search_path = ''/);
  assert.match(migration, /grant execute on function public\.get_seller_follower_count\(uuid\) to anon, authenticated/);
  assert.match(migration, /notify_followers_of_new_listing/);
  assert.match(migration, /new\.status <> 'active'/);
  assert.match(migration, /follows\.seller_id = new\.user_id/);
  assert.match(migration, /'followed_seller_listing'/);
  assert.match(migration, /on conflict \(dedupe_key\)/);
  assert.match(migration, /after insert or update of status on public\.listings/);
});

test("seller profile can follow and unfollow without exposing follower identities", async () => {
  const component = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(component, /get_seller_follower_count/);
  assert.match(component, /from\("seller_follows"\)/);
  assert.match(component, /async function toggleFollowSeller\(\)/);
  assert.match(component, /follower_id: requestedUserId, seller_id: requestedSellerId/);
  assert.match(component, /seller-follow-button/);
  assert.match(component, /onRequireLogin/);
  assert.match(component, /onListingSelect, onRequireLogin \}\)/);
  assert.match(component, /isOwn/);
});

test("follow controls and new-listing notifications are translated", () => {
  assert.equal(translate("EN", "Follow seller"), "Follow seller");
  assert.equal(translate("KA", "Follow seller"), "გამყიდველის გამოწერა");
  assert.equal(translate("RU", "Follow seller"), "Подписаться");
  assert.equal(translate("KA", "New listing from a seller you follow"), "ახალი განცხადება თქვენ მიერ გამოწერილი გამყიდველისგან");
  assert.equal(translate("RU", "New listing from a seller you follow"), "Новое объявление от продавца, на которого вы подписаны");
});
