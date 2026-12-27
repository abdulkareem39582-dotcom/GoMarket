import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
const serviceWorker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

test("the PWA manifest uses a separate maskable icon and every local icon exists", async () => {
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  assert.notEqual(manifest.icons[0].src, manifest.icons[1].src, "maskable icon must be distinct from the standard icon");
  assert.equal(manifest.icons[1].purpose, "maskable");
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith("/"), "manifest icon must use a root-relative URL");
    await readFile(new URL("../public" + icon.src, import.meta.url));
  }
});

test("the service worker versions and caches the complete static PWA shell", () => {
  assert.match(serviceWorker, /gomarket-shell-v2/);
  for (const asset of ["/offline.html", "/gomarket-icon.svg", "/gomarket-logo.svg", "/gomarket-logo-dark.svg", "/marketplace-hero.svg"]) {
    assert.ok(serviceWorker.includes(asset), "missing cached PWA asset: " + asset);
  }
  assert.match(serviceWorker, /Never cache Supabase requests, user content, messages, authentication, or uploads/);
});
