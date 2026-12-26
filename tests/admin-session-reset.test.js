import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("account changes immediately clear the previous account's privileged and private overlays", () => {
  assert.match(app, /const authUserIdRef = useRef\(null\)/);
  const listenerStart = app.indexOf("supabase.auth.onAuthStateChange");
  const listenerEnd = app.indexOf("return () => subscription.unsubscribe()", listenerStart);
  assert.ok(listenerStart >= 0 && listenerEnd > listenerStart);
  const listener = app.slice(listenerStart, listenerEnd);
  const accountChangeGuard = listener.indexOf("authUserIdRef.current !== null && authUserIdRef.current !== nextUserId");
  const setAdminFalse = listener.indexOf("setIsAdmin(false)", accountChangeGuard);
  const hideAdmin = listener.indexOf("setShowAdmin(false)", accountChangeGuard);
  const hideMessages = listener.indexOf("setShowMessages(false)", accountChangeGuard);
  const updateUser = listener.indexOf("setUser(session?.user ?? null)");
  assert.ok(accountChangeGuard >= 0);
  assert.ok(setAdminFalse > accountChangeGuard && setAdminFalse < updateUser);
  assert.ok(hideAdmin > accountChangeGuard && hideAdmin < updateUser);
  assert.ok(hideMessages > accountChangeGuard && hideMessages < updateUser);
  assert.match(app, /\{showMyAds && user &&/);

  for (const reset of [
    "setShowMyAds(false)",
    "setShowNotifications(false)",
    "setShowFavorites(false)",
    "setShowForm(false)",
    "setShowPhotoViewer(false)",
    "setSellerProfileId(null)",
    "setNotifications([])",
    "setMyAds([])",
    "setServicePaymentOrders([])",
    "setServicePaymentsAvailable(null)",
    "setSellerStats({ active: 0, sold: 0, conversations: 0, messages: 0, views: 0 })",
    "setSellerFollowers(0)",
    "setFeaturedListingIds([])",
    "setEditingListing(null)",
    "setSelectedListing(null)",
    "setFavoriteIds([])",
    "setFavoriteListings([])",
    "setLoadingFavoriteListings(false)",
    "setSavingListing(false)",
  ]) {
    const resetIndex = listener.indexOf(reset, accountChangeGuard);
    assert.ok(resetIndex > accountChangeGuard && resetIndex < updateUser, `missing identity-change reset: ${reset}`);
  }
});

test("pending My Ads requests cannot write data after the signed-in account changes", () => {
  const start = app.indexOf("async function openMyAds()");
  const end = app.indexOf("function startEditingAd", start);
  assert.ok(start >= 0 && end > start);
  const handler = app.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id/);
  assert.match(handler, /const isCurrentAccount = \(\) => authUserIdRef\.current === requestedUserId/);
  assert.equal((handler.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length, 6);
  assert.match(handler, /\.eq\("user_id", requestedUserId\)/);
  assert.match(handler, /\.eq\("seller_id", requestedUserId\)/);
  assert.match(handler, /p_seller_id: requestedUserId/);
  assert.ok(handler.lastIndexOf("if (!isCurrentAccount()) return;") < handler.indexOf("setShowMyAds(true)"));
});


test("listing mutations cannot write stale account results into the next session", () => {
  const handler = (startMarker, endMarker) => {
    const start = app.indexOf(startMarker);
    const end = app.indexOf(endMarker, start);
    assert.ok(start >= 0 && end > start, `missing handler: ${startMarker}`);
    return app.slice(start, end);
  };

  const publish = handler("async function publishListing(event)", "async function startConversation(");
  assert.match(publish, /const requestedUserId = user\.id/);
  assert.match(publish, /const isCurrentAccount = \(\) => authUserIdRef\.current === requestedUserId/);
  assert.match(publish, /\.eq\("user_id", requestedUserId\)/);
  assert.match(publish, /user_id: requestedUserId/);
  assert.match(publish, /if \(!isCurrentAccount\(\)\) return;/);
  assert.match(publish, /if \(!isCurrentAccount\(\)\) throw Object\.assign\(new Error\("Account changed during listing upload\."\)/);
  assert.ok(publish.indexOf("if (!isCurrentAccount()) return;") < publish.indexOf("setListings("));
  assert.match(publish, /finally \{\s*if \(isCurrentAccount\(\)\) setSavingListing\(false\);/);

  const pause = handler("async function toggleAdPause(item)", "async function renewAd(item)");
  const renew = handler("async function renewAd(item)", "async function setAdStatus(item, status)");
  const status = handler("async function setAdStatus(item, status)", "async function deleteAd(item)");
  const deletion = handler("async function deleteAd(item)", "async function toggleFavorite(listing)");
  const favorite = handler("async function toggleFavorite(listing)", "async function installGoMarket()");

  for (const [name, source] of [["pause", pause], ["renew", renew], ["status", status], ["delete", deletion], ["favorite", favorite]]) {
    assert.match(source, /const requestedUserId = user\.id/, `${name} captures initiating identity`);
    assert.match(source, /const isCurrentAccount = \(\) => authUserIdRef\.current === requestedUserId/, `${name} defines session guard`);
    assert.match(source, /if \(!isCurrentAccount\(\)\) return;/, `${name} suppresses stale UI writes`);
  }
  assert.match(pause, /\.eq\("user_id", requestedUserId\)/);
  assert.match(status, /\.eq\("user_id", requestedUserId\)/);
  assert.match(deletion, /\.eq\("user_id", requestedUserId\)/);
  assert.match(deletion, /await cleanupUploadedListingPhotos/);
  const deleteAwait = deletion.indexOf('await supabase.from("listings").delete()');
  const cleanupAwait = deletion.indexOf("await cleanupUploadedListingPhotos");
  assert.ok(deletion.indexOf("if (!isCurrentAccount()) return;", deleteAwait) > deleteAwait);
  assert.ok(deletion.indexOf("if (!isCurrentAccount()) return;", deleteAwait) < cleanupAwait);
  assert.ok(deletion.lastIndexOf("if (!isCurrentAccount()) return;") > cleanupAwait);
  assert.match(favorite, /\.delete\(\)\.eq\("user_id", requestedUserId\)/);
  assert.match(favorite, /insert\(\{ user_id: requestedUserId,/);
  assert.ok(favorite.includes("const mutationKey = `${requestedUserId}:${id}`"));
  assert.match(favorite, /has\(mutationKey\)/);
  assert.match(favorite, /add\(mutationKey\)/);
  assert.match(favorite, /delete\(mutationKey\)/);
});


test("conversation startup cannot open or write chat UI after the initiating account changes", () => {
  const start = app.indexOf("async function startConversation(");
  const end = app.indexOf("function openListingDetails(", start);
  assert.ok(start >= 0 && end > start);
  const handler = app.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id/);
  assert.match(handler, /const isCurrentAccount = \(\) => authUserIdRef\.current === requestedUserId/);
  assert.match(handler, /\.eq\("buyer_id", requestedUserId\)/);
  assert.match(handler, /buyer_id: requestedUserId/);
  assert.match(handler, /sender_id: requestedUserId/);
  assert.equal((handler.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length, 4);
  const awaits = [...handler.matchAll(/await supabase/g)].map(match => match.index);
  assert.equal(awaits.length, 3);
  for (const index of awaits) {
    const guard = handler.indexOf("if (!isCurrentAccount()) return;", index);
    assert.ok(guard > index, "every awaited request is followed by an account guard");
  }
  assert.ok(handler.lastIndexOf("if (!isCurrentAccount()) return;") < handler.indexOf("setActiveConversationId(conversationId)"));
});
