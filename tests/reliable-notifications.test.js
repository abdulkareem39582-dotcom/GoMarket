import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop message alerts are centralized and open the exact conversation", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(app, /table: "messages" \}, async payload =>/);
  assert.match(app, /gomarket-message-\$\{conversation\.id\}/);
  assert.match(app, /notification\.onclick = \(\) =>/);
  assert.match(app, /setActiveConversationId\(conversation\.id\)/);
  assert.match(app, /setShowMessages\(true\)/);
  assert.doesNotMatch(messages, /gomarket-all-message-notifications/);
});

test("desktop system alerts navigate to the relevant seller destination", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /notification\.onclick = async \(\) =>/);
  assert.match(app, /payload\.new\?\.type === "listing_expiring"/);
  assert.match(app, /setShowMyAds\(true\)/);
  assert.match(app, /payload\.new\?\.listing_id/);
  assert.match(app, /setSelectedListing\(data\)/);
});

test("seller promotion decisions create private in-app notifications", async () => {
  const migration = await readFile(new URL("../supabase/listing-promotion-notifications.sql", import.meta.url), "utf8");
  assert.match(migration, /security definer/i);
  assert.match(migration, /new\.seller_id/);
  assert.match(migration, /Your promotion was approved/);
  assert.match(migration, /Your promotion was not approved/);
  assert.match(migration, /Your featured promotion has ended/);
  assert.match(migration, /on conflict \(dedupe_key\)/i);
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /senderName: ui\(row\.title\)/);
  assert.match(app, /: ui\(item\.body\)/);
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  for (const language of ["EN", "KA", "RU"]) {
    assert.match(translations, new RegExp('Object\\.assign\\(words\\.' + language));
  }
});

test("featured promotion expiry job sends one advance reminder and marks ended promotions", async () => {
  const job = await readFile(new URL("../supabase/listing-promotion-expiry-reminders.sql", import.meta.url), "utf8");
  assert.match(job, /private\.process_listing_promotion_expiry/);
  assert.match(job, /set status = 'expired'/);
  assert.match(job, /expires_at <= now\(\) \+ interval '24 hours'/);
  assert.match(job, /listing-promotion-expiring:/);
  assert.match(job, /on conflict \(dedupe_key\)/i);
  assert.match(job, /'0 \* \* \* \*'/);
  assert.match(job, /revoke all on function private\.process_listing_promotion_expiry\(\) from public, anon, authenticated/i);
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(translations, /Your featured promotion is ending soon/);
  assert.match(translations, /თქვენი გამორჩეული აქციის ვადა იწურება/);
  assert.match(translations, /Срок выделенного продвижения скоро истекает/);
});
