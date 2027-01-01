import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("account identity changes clear private UI state before the next account is rendered", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const boundary = source.indexOf("if (authUserIdRef.current !== null && authUserIdRef.current !== nextUserId)");
  assert.notEqual(boundary, -1, "account-change cleanup guard must exist");
  const nextIdentity = source.indexOf("authUserIdRef.current = nextUserId", boundary);
  assert.notEqual(nextIdentity, -1, "auth identity update must follow cleanup");
  const cleanup = source.slice(boundary, nextIdentity);

  for (const expected of [
    "setIsAdmin(false)",
    "setShowAdmin(false)",
    "setShowMessages(false)",
    "setActiveConversationId(null)",
    "setMyAds([])",
    "setNotifications([])",
    "setFavoriteIds([])",
    "setFavoriteListings([])",
    "setSavedSearches([])",
    "setSelectedPhotos([])",
    "setRemainingEditPhotos([])",
    "setCategoryDetails({})",
    'setForm({ title: "", price: "", currency: "GEL", city: "Batumi", category: "Electronics", description: "", condition: "Used" })',
    "setSelectedListing(null)",
    "setReportingListing(null)"
  ]) {
    assert.ok(cleanup.includes(expected), `account-change cleanup must include ${expected}`);
  }
});
