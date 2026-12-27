import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
const serviceWorker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

test("every local PWA manifest icon exists in the public directory", async () => {
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith("/"), "manifest icon must use a root-relative URL");
    await readFile(new URL("../public" + icon.src, import.meta.url));
  }
});

test("the homepage hero preload resolves to a real public asset", async () => {
  const match = html.match(/<link[^>]+rel="preload"[^>]+as="image"[^>]+href="([^"]+)"/);
  assert.ok(match, "homepage image preload exists");
  assert.ok(match[1].startsWith("/"), "preload URL is root-relative");
  await readFile(new URL("../public" + match[1], import.meta.url));
});

test("the service worker versions and caches the complete static PWA shell", () => {
  assert.match(serviceWorker, /gomarket-shell-v2/);
  for (const asset of ["/offline.html", "/gomarket-icon.svg", "/gomarket-logo.svg", "/gomarket-logo-dark.svg", "/marketplace-hero.svg"]) {
    assert.ok(serviceWorker.includes(asset), "missing cached PWA asset: " + asset);
  }
  assert.match(serviceWorker, /Never cache Supabase requests, user content, messages, authentication, or uploads/);
});
