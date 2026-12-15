import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("GoMarket logo, favicon, app icon and PWA manifest use one brand palette", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const manifest = await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  const icon = await readFile(new URL("../public/gomarket-icon.svg", import.meta.url), "utf8");
  const logo = await readFile(new URL("../public/gomarket-logo.svg", import.meta.url), "utf8");
  assert.ok(html.includes('rel="icon" type="image/svg+xml" href="/gomarket-icon.svg"'));
  assert.ok(html.includes('rel="apple-touch-icon" href="/gomarket-icon.svg"'));
  assert.ok(html.includes('content="#0E7C7B"'));
  assert.ok(manifest.includes('"theme_color": "#0E7C7B"'));
  assert.ok(manifest.includes('"/gomarket-icon.svg"'));
  assert.ok(icon.includes('viewBox="0 0 64 64"'));
  assert.ok(icon.includes("#0E7C7B") && icon.includes("#FFAD4D"));
  assert.ok(logo.includes("#0B2540") && logo.includes("#0E7C7B"));
});

test("header uses responsive wordmark and a separate dark-background variant exists", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const darkLogo = await readFile(new URL("../public/gomarket-logo-dark.svg", import.meta.url), "utf8");
  assert.ok(app.includes('src="/gomarket-logo.svg"'));
  assert.ok(css.includes(".brand-logo"));
  assert.ok(css.includes("@media (max-width:640px)"));
  assert.ok(darkLogo.includes("#F7FAFC") && darkLogo.includes("#5AD1C9"));
});

test("typography includes Georgian plus Latin/Cyrillic-capable families", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.ok(css.includes("Noto+Sans+Georgian"));
  assert.ok(css.includes("DM+Sans"));
  assert.ok(css.includes("Manrope"));
});

test("site colors match the approved teal, navy and orange logo palette", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(css, /--brand-teal:\s*#0E7C7B/i);
  assert.match(css, /--brand-navy:\s*#0B2540/i);
  assert.match(css, /--brand-orange:\s*#FFAD4D/i);
  assert.match(css, /\.brand-accent \{ color: var\(--brand-teal\) !important; \}/);
  assert.match(css, /\.sell-banner[\s\S]*?background: linear-gradient\(115deg, #0E7C7B 0%, #0B2540 100%\)/);
});

test("PWA maskable icon uses a full-bleed background and the manifest references it", async () => {
  const manifest = await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  const icon = await readFile(new URL("../public/gomarket-icon-maskable.svg", import.meta.url), "utf8");
  assert.match(manifest, /"src": "\/gomarket-icon-maskable\.svg"[\s\S]*?"purpose": "maskable"/);
  assert.match(icon, /<rect width="64" height="64" fill="#0E7C7B"\/>/);
  assert.match(icon, /fill="#FFAD4D"/);
});

test("legacy logo colors no longer override the current wordmark palette", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.equal(css.toLowerCase().includes("#0f5961"), false);
  assert.equal(css.toLowerCase().includes("#0b434a"), false);
  assert.equal(css.toLowerCase().includes("#102b33"), false);
  assert.equal(css.toLowerCase().includes("#ffb653"), false);
  assert.equal(css.toLowerCase().includes("#ffa936"), false);
  assert.match(css, /\.primary-button \{ background: #0E7C7B; \}/);
  assert.match(css, /\.header-post, \.hero-post-button \{[\s\S]*?background: #FFAD4D/);
});
