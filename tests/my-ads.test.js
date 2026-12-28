import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { translate } from "../src/i18n.js";
import MyAdRow from "../src/MyAdRow.js";
import {
  buildListingPayload,
  buildAdminModerationUpdate,
  cleanupRemovedListingPhotos,
  cleanupUploadedListingPhotos,
  formatListingPrice,
  getActivePublicListings,
  getMyAdStatus,
  getRemovedListingStoragePaths,
  getListingStoragePaths,
  getSellerPauseUpdate,
  isSellerPaused
} from "../src/lib/my-ads-utils.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-06T12:00:00.000Z");
const paused = {
  id: "paused-1",
  status: "hidden",
  details: { _sellerPaused: true, _sellerPauseModerationClear: true }
};

test("USD prices render with $ and edit payload retains USD", () => {
  assert.equal(formatListingPrice(1234.5, "USD"), "$1,234.50");
  assert.match(formatListingPrice(1234.5, "GEL"), /₾/);

  const payload = buildListingPayload(
    { title: " Camera ", price: "250", currency: "USD", city: "Batumi", category: "Electronics", condition: "Used", description: " Good " },
    { color: "Black" },
    ["cover.jpg", "second.jpg"],
    ["new.jpg"]
  );
  assert.equal(payload.currency, "USD");
  assert.deepEqual(payload.photo_urls, ["cover.jpg", "second.jpg", "new.jpg"]);
  assert.equal(payload.photo_urls[0], "cover.jpg");
});


test("expiry boundary and invalid dates are treated as expired and excluded from public listings", () => {
  const expiresAt = new Date(NOW).toISOString();
  assert.equal(getMyAdStatus({ status: "active", expires_at: expiresAt }, NOW), "Expired");
  assert.equal(getMyAdStatus({ status: "active", expires_at: "not-a-date" }, NOW), "Expired");
  assert.equal(getMyAdStatus({ status: "active", expires_at: new Date(NOW + 1).toISOString() }, NOW), "Active");

  const visible = getActivePublicListings([
    { id: "future", status: "active", expires_at: new Date(NOW + 1).toISOString() },
    { id: "no-expiry", status: "active", expires_at: null },
    { id: "boundary", status: "active", expires_at: expiresAt },
    { id: "past", status: "active", expires_at: new Date(NOW - 1).toISOString() },
    { id: "invalid", status: "active", expires_at: "not-a-date" },
    { id: "hidden", status: "hidden" },
    { id: "sold", status: "sold" }
  ], NOW);
  assert.deepEqual(visible.map((item) => item.id), ["future", "no-expiry"]);
});

test("My Ads row does not display invalid expiry dates", () => {
  const html = renderToStaticMarkup(React.createElement(MyAdRow, {
    item: { id: "invalid-expiry", title: "Bad date", status: "active", expires_at: "not-a-date", city: "Batumi", category: "Electronics", price: 10, currency: "GEL" },
    now: NOW, ui: (value) => value, onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
  }));
  assert.equal(html.includes("Invalid Date"), false);
  assert.equal(html.includes("NaN"), false);
});

test("seller pause hides from public active feed and reactivation restores it", () => {
  const pauseUpdate = getSellerPauseUpdate({ id: "a1", status: "active", details: { color: "blue" } }, NOW);
  assert.equal(pauseUpdate.status, "hidden");
  assert.equal(pauseUpdate.details._sellerPaused, true);
  assert.equal(pauseUpdate.details._sellerPauseModerationClear, true);

  const feedAfterPause = getActivePublicListings([{ id: "a1", ...pauseUpdate }, { id: "a2", status: "active" }]);
  assert.deepEqual(feedAfterPause.map((item) => item.id), ["a2"]);

  const reactivateUpdate = getSellerPauseUpdate({ ...paused, details: { ...paused.details, color: "blue" } }, NOW);
  assert.equal(reactivateUpdate.status, "active");
  assert.equal(reactivateUpdate.expires_at, new Date(NOW + 30 * DAY).toISOString());
  assert.equal("_sellerPaused" in reactivateUpdate.details, false);
  assert.equal("_sellerPauseModerationClear" in reactivateUpdate.details, false);

  const feedAfterReactivate = getActivePublicListings([{ id: "a1", ...reactivateUpdate }]);
  assert.deepEqual(feedAfterReactivate.map((item) => item.id), ["a1"]);
});

test("moderation-hidden and ambiguous legacy hidden ads fail closed", () => {
  const moderationHidden = {
    status: "hidden",
    details: { _sellerPaused: true, _sellerPauseModerationClear: true, _moderationHidden: true }
  };
  const legacyAmbiguous = { status: "hidden", details: { _sellerPaused: true } };
  const legacyHidden = { status: "hidden", details: {} };

  for (const item of [moderationHidden, legacyAmbiguous, legacyHidden]) {
    assert.equal(getMyAdStatus(item, NOW), "Hidden");
    assert.equal(isSellerPaused(item), false);
    assert.equal(getSellerPauseUpdate(item, NOW), null);
  }

  const adminHiddenPaused = buildAdminModerationUpdate(paused, "hidden");
  assert.equal(adminHiddenPaused.status, "hidden");
  assert.equal(adminHiddenPaused.details._moderationHidden, true);
  assert.equal("_sellerPaused" in adminHiddenPaused.details, false);
  assert.equal("_sellerPauseModerationClear" in adminHiddenPaused.details, false);
  assert.equal(getSellerPauseUpdate(adminHiddenPaused, NOW), null);

  const adminHiddenActive = buildAdminModerationUpdate({ status: "active", details: {} }, "hidden");
  assert.equal(adminHiddenActive.details._moderationHidden, true);

  const restoredByAdmin = buildAdminModerationUpdate(adminHiddenPaused, "active");
  assert.equal(restoredByAdmin.status, "active");
  assert.equal("_moderationHidden" in restoredByAdmin.details, false);
  assert.equal(getMyAdStatus(restoredByAdmin, NOW), "Active");
  assert.equal(getSellerPauseUpdate(restoredByAdmin, NOW).status, "hidden");

  const hiddenRowHtml = renderToStaticMarkup(React.createElement(MyAdRow, {
    item: adminHiddenPaused, language: "EN", ui: (value) => translate("EN", value),
    onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
  }));
  assert.equal(hiddenRowHtml.includes("Reactivate"), false, "seller must not see a Reactivate action for moderation-hidden ads");
});

test("photo reorder sets first remaining photo as cover and removed URLs are deduplicated", () => {
  const oldPhotos = [
    "https://example.test/storage/v1/object/public/listing-photos/user-1/a.jpg",
    "https://example.test/storage/v1/object/public/listing-photos/user-1/b.jpg",
    "https://example.test/storage/v1/object/public/listing-photos/user-1/a.jpg"
  ];
  const reordered = [oldPhotos[1], "new-cover.jpg"];
  const payload = buildListingPayload(
    { title: "Ad", price: "10", currency: "GEL", city: "Batumi", category: "Other", condition: "Used", description: "" },
    {},
    reordered,
    []
  );
  assert.equal(payload.photo_urls[0], oldPhotos[1]);
  assert.deepEqual(getRemovedListingStoragePaths(oldPhotos, reordered, "user-1"), ["user-1/a.jpg"]);
});

test("listing deletion extracts every owner-folder photo from arrays and nested details", () => {
  const listing = {
    photo_urls: [
      "https://cdn.test/storage/v1/object/public/listing-photos/user-1/cover%20photo.jpg",
      "https://cdn.test/storage/v1/object/public/listing-photos/user-2/foreign.jpg"
    ],
    details: {
      gallery: [
        "legacy/user-1/ignored.jpg",
        "https://cdn.test/storage/v1/object/public/listing-photos/user-1/detail.jpg?width=640",
        { nested: "user-1/legacy.jpg" }
      ],
      description: "See https://cdn.test/storage/v1/object/public/listing-photos/user-1/cover%20photo.jpg"
    }
  };
  assert.deepEqual(
    getListingStoragePaths(listing, "user-1"),
    [
      "user-1/cover%20photo.jpg",
      "user-1/detail.jpg",
      "user-1/legacy.jpg"
    ]
  );
  assert.deepEqual(getListingStoragePaths(listing, null), []);
});

test("shared Storage references prevent deletion; unreferenced files are deleted after reference scan", async () => {
  const removedPaths = ["user-1/shared.jpg", "user-1/orphan.jpg"];
  const deleted = [];
  const supabase = {
    from(table) {
      assert.equal(table, "listings");
      const query = {
        select(columns) { assert.equal(columns, "id,photo_urls,details"); return query; },
        neq(column, value) { assert.equal(column, "id"); assert.equal(value, "edited"); return query; },
        async range(from, to) {
          assert.equal(from, 0);
          assert.equal(to, 499);
          return {
            data: [{ id: "other-listing", photo_urls: ["https://cdn.test/user-1/shared.jpg"], details: { gallery: ["user-1/shared.jpg"] } }],
            error: null
          };
        }
      };
      return query;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "listing-photos");
        return { async remove(paths) { deleted.push(...paths); return { error: null }; } };
      }
    }
  };

  const result = await cleanupRemovedListingPhotos({
    supabase, listingId: "edited", updatedDetails: {}, removedPaths
  });
  assert.deepEqual(deleted, ["user-1/orphan.jpg"]);
  assert.deepEqual(result.deletedPaths, ["user-1/orphan.jpg"]);
  assert.deepEqual(result.retainedPaths, ["user-1/shared.jpg"]);
});

test("Storage removal exceptions are returned as cleanup errors without failing listing deletion", async () => {
  const supabase = {
    from() {
      const query = {
        select() { return query; },
        neq() { return query; },
        async range() { return { data: [], error: null }; }
      };
      return query;
    },
    storage: {
      from() {
        return { async remove() { throw new Error("Storage request interrupted"); } };
      }
    }
  };
  const result = await cleanupRemovedListingPhotos({
    supabase, listingId: "deleted", updatedDetails: {}, removedPaths: ["user-1/photo.jpg"]
  });
  assert.deepEqual(result.deletedPaths, []);
  assert.deepEqual(result.retainedPaths, ["user-1/photo.jpg"]);
  assert.match(result.error.message, /Storage request interrupted/);
});

test("Storage deletion fails closed when the listing reference query errors", async () => {
  let removeCalled = false;
  const supabase = {
    from() {
      const query = {
        select() { return query; },
        neq() { return query; },
        async range() { return { data: null, error: new Error("RLS/query unavailable") }; }
      };
      return query;
    },
    storage: { from() { return { async remove() { removeCalled = true; return { error: null }; } }; } }
  };
  const result = await cleanupRemovedListingPhotos({
    supabase, listingId: "edited", updatedDetails: {}, removedPaths: ["user-1/maybe-shared.jpg"]
  });
  assert.equal(removeCalled, false);
  assert.equal(result.deletedPaths.length, 0);
  assert.deepEqual(result.retainedPaths, ["user-1/maybe-shared.jpg"]);
  assert.ok(result.error);
});


test("uploaded-photo cleanup retains files referenced by a committed listing and deletes only orphans", async () => {
  const removed = [];
  const ranges = [];
  const firstPage = Array.from({ length: 500 }, (_, index) => ({
    id: `listing-${index}`, photo_urls: [], details: {}
  }));
  const supabase = {
    from(table) {
      assert.equal(table, "listings");
      const query = {
        select(columns) { assert.equal(columns, "id,photo_urls,details"); return query; },
        async range(from, to) {
          ranges.push([from, to]);
          return from === 0
            ? { data: firstPage, error: null }
            : { data: [{ id: "committed-listing", photo_urls: ["https://cdn.test/user-1/saved.jpg"], details: { gallery: ["user-1/saved.jpg"] } }], error: null };
        }
      };
      return query;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "listing-photos");
        return { async remove(paths) { removed.push(...paths); return { error: null }; } };
      }
    }
  };

  const result = await cleanupUploadedListingPhotos({
    supabase,
    uploadedPaths: ["user-1/saved.jpg", "user-1/orphan.jpg", "user-1/orphan.jpg"]
  });

  assert.deepEqual(ranges, [[0, 499], [500, 999]]);
  assert.deepEqual(removed, ["user-1/orphan.jpg"]);
  assert.deepEqual(result.deletedPaths, ["user-1/orphan.jpg"]);
  assert.deepEqual(result.retainedPaths, ["user-1/saved.jpg"]);
  assert.equal(result.error, null);
});

test("uploaded-photo cleanup fails closed when listing reference scan fails", async () => {
  let removeCalled = false;
  const supabase = {
    from(table) {
      assert.equal(table, "listings");
      const query = {
        select() { return query; },
        async range() { return { data: null, error: new Error("Listings query unavailable") }; }
      };
      return query;
    },
    storage: {
      from() {
        return { async remove() { removeCalled = true; return { error: null }; } };
      }
    }
  };

  const result = await cleanupUploadedListingPhotos({
    supabase,
    uploadedPaths: ["user-1/possibly-saved.jpg"]
  });
  assert.equal(removeCalled, false);
  assert.deepEqual(result.deletedPaths, []);
  assert.deepEqual(result.retainedPaths, ["user-1/possibly-saved.jpg"]);
  assert.match(result.error.message, /Listings query unavailable/);
});

test("My Ads row renders localized status, expiry and controls in EN, KA and RU", () => {
  const item = {
    id: "localized",
    title: "Test camera",
    status: "active",
    price: 100,
    currency: "USD",
    city: "Batumi",
    category: "Electronics",
    expires_at: new Date(NOW + 2 * DAY).toISOString(),
    photo_urls: ["cover.jpg"]
  };

  for (const language of ["EN", "KA", "RU"]) {
    const ui = (value) => translate(language, value);
    const html = renderToStaticMarkup(React.createElement(MyAdRow, {
      item, language, ui, now: NOW,
      onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
    }));
    assert.match(html, /my-ad-row/);
    assert.match(html, /\$100\.00/);
    assert.ok(html.includes(ui("Active")), language + " status translation");
    assert.ok(html.includes(ui("Pause")), language + " pause control");
    assert.ok(html.includes(ui("Expires in {days} days").replace("{days}", "2")), language + " expiry text");
  }
});

test("360px responsive CSS contract keeps My Ads rows and action buttons shrinkable", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const mobile = css.match(/@media \(max-width: 560px\) \{([\s\S]*?)\n\}/);
  assert.ok(mobile, "mobile My Ads media query exists and applies at 360px");
  assert.match(mobile[1], /\.my-ad-row\s*\{[^}]*display:\s*grid/s);
  assert.match(mobile[1], /grid-template-columns:\s*54px\s+minmax\(0,\s*1fr\)/);
  assert.match(mobile[1], /\.my-ad-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(mobile[1], /overflow-wrap:\s*anywhere/);
  assert.match(mobile[1], /\.my-ads-modal/);
});


test("notification center can mark unread notifications and incoming messages as read", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function markAllNotificationsRead\(\)/);
  assert.match(app, /from\("user_notifications"\)\.update\(\{ read_at: readAt \}\)\.eq\("user_id", user\.id\)/);
  assert.match(app, /from\("messages"\)\.update\(\{ read_at: readAt \}\)[\s\S]*\.neq\("sender_id", user\.id\)/);
  assert.match(app, /ui\("Mark all read"\)/);
  assert.match(app, /disabled=\{isMarkingNotificationsRead\}/);
  assert.match(app, /setNotifications\(\[\]\);\s*setUnreadMessages\(0\)/);
  assert.equal(translate("KA", "Mark all read"), "ყველას წაკითხულად მონიშვნა");
  assert.equal(translate("RU", "Mark all read"), "Отметить все прочитанными");
});


test("expired listings never show an incorrect Expires today countdown", () => {
  const expiredHtml = renderToStaticMarkup(React.createElement(MyAdRow, {
    item: { id: "past-expiry", title: "Expired camera", status: "active", expires_at: new Date(NOW - 1).toISOString(), city: "Batumi", category: "Electronics", price: 10, currency: "GEL" },
    now: NOW, ui: (value) => value, onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
  }));
  assert.match(expiredHtml, /Expired/);
  assert.equal(expiredHtml.includes("Expires today"), false);
  assert.equal(expiredHtml.includes("Expires in"), false);

  const todayHtml = renderToStaticMarkup(React.createElement(MyAdRow, {
    item: { id: "expires-today", title: "Today camera", status: "active", expires_at: new Date(NOW + 1).toISOString(), city: "Batumi", category: "Electronics", price: 10, currency: "GEL" },
    now: NOW, ui: (value) => value, onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
  }));
  assert.match(todayHtml, /Expires today/);
});

test("seller status transitions use the status observed when the action began", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const [name, nextName] of [
    ["async function toggleAdPause(item)", "async function renewAd(item)"],
    ["async function renewAd(item)", "async function setAdStatus(item, status)"],
    ["async function setAdStatus(item, status)", "async function deleteAd(item)"]
  ]) {
    const start = app.indexOf(name);
    const end = app.indexOf(nextName, start + name.length);
    assert.ok(start >= 0 && end > start, name);
    const handler = app.slice(start, end);
    assert.match(handler, /\.eq\("id", item\.id\)/);
    assert.match(handler, /\.eq\("user_id", user\.id\)/);
    assert.match(handler, /\.eq\("status", item\.status\)/);
  }
});

test("expired active listings do not offer a meaningless Pause action", () => {
  const html = renderToStaticMarkup(React.createElement(MyAdRow, {
    item: { id: "expired-pause", title: "Expired camera", status: "active", expires_at: new Date(NOW - 1).toISOString(), city: "Batumi", category: "Electronics", price: 10, currency: "GEL" },
    now: NOW, ui: (value) => value, onRenew() {}, onPause() {}, onReactivate() {}, onSold() {}, onRelist() {}, onEdit() {}, onDelete() {}
  }));
  assert.match(html, /Expired/);
  assert.equal(html.includes(">Pause<"), false);
  assert.match(html, /Renew 30 days/);
});