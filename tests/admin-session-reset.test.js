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
