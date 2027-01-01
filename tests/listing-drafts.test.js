import test from "node:test";
import assert from "node:assert/strict";
import {
  clearListingDraft, getListingDraftStorageKey, readListingDraft, writeListingDraft
} from "../src/lib/listing-drafts.js";
import { translate } from "../src/i18n.js";

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

test("listing drafts are scoped to a specific authenticated user", () => {
  const storage = createStorage();
  const form = { title: "Used bicycle", category: "Sports", currency: "GEL" };
  const details = { itemType: "Bicycle" };
  assert.equal(writeListingDraft(storage, "user-a", form, details), true);
  assert.deepEqual(readListingDraft(storage, "user-a").form, form);
  assert.equal(readListingDraft(storage, "user-b"), null);
  assert.notEqual(getListingDraftStorageKey("user-a"), getListingDraftStorageKey("user-b"));
});

test("listing drafts round-trip only serializable form and category details", () => {
  const storage = createStorage();
  const form = { title: "Apartment", category: "Real Estate", currency: "USD", price: "120000" };
  const details = { listingType: "For sale", propertyType: "Apartment", areaSqm: "70" };
  assert.equal(writeListingDraft(storage, "user-a", form, details), true);
  const draft = readListingDraft(storage, "user-a");
  assert.deepEqual(draft.form, form);
  assert.deepEqual(draft.categoryDetails, details);
  assert.equal(typeof draft.savedAt, "string");
});

test("missing, malformed and unsupported-version drafts are ignored", () => {
  const storage = createStorage();
  assert.equal(readListingDraft(storage, "user-a"), null);
  storage.setItem(getListingDraftStorageKey("user-a"), "{bad json");
  assert.equal(readListingDraft(storage, "user-a"), null);
  storage.setItem(getListingDraftStorageKey("user-a"), JSON.stringify({ version: 99, form: {}, categoryDetails: {} }));
  assert.equal(readListingDraft(storage, "user-a"), null);
});

test("draft storage failures are reported without throwing", () => {
  const storage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("quota"); },
    removeItem() { throw new Error("blocked"); }
  };
  assert.equal(readListingDraft(storage, "user-a"), null);
  assert.equal(writeListingDraft(storage, "user-a", {}, {}), false);
  assert.equal(clearListingDraft(storage, "user-a"), false);
});

test("clearing a listing draft removes only the selected account draft", () => {
  const storage = createStorage();
  writeListingDraft(storage, "user-a", { title: "A" }, {});
  writeListingDraft(storage, "user-b", { title: "B" }, {});
  assert.equal(clearListingDraft(storage, "user-a"), true);
  assert.equal(readListingDraft(storage, "user-a"), null);
  assert.equal(readListingDraft(storage, "user-b").form.title, "B");
});

test("listing draft actions and guidance are translated in Georgian and Russian", () => {
  const keys = [
    "Save draft",
    "Discard draft",
    "Draft saved on this device. Photos are not saved; add them again when you publish.",
    "Draft restored. Photos must be selected again before publishing.",
    "Could not save your draft on this device.",
    "Draft discarded."
  ];
  for (const key of keys) {
    assert.equal(translate("EN", key), key);
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});
