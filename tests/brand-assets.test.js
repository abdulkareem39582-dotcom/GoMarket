import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("GoMarket logo, favicon, app icon and PWA manifest use one brand palette", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const manifest = await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  const icon = await readFile(new URL("../public/gomarket-icon.svg", import.meta.url), "utf8");
  const maskableIcon = await readFile(new URL("../public/gomarket-icon-maskable.svg", import.meta.url), "utf8");
  const logo = await readFile(new URL("../public/gomarket-logo.svg", import.meta.url), "utf8");
  assert.ok(html.includes('rel="icon" type="image/svg+xml" href="/gomarket-icon.svg"'));
  assert.ok(html.includes('rel="apple-touch-icon" href="/gomarket-icon.svg"'));
  assert.ok(html.includes('content="#0B2540"'));
  assert.ok(manifest.includes('"theme_color": "#0B2540"'));
  const manifestIcons = JSON.parse(manifest).icons;
  assert.equal(manifestIcons.find(item => item.purpose === "any")?.src, "/gomarket-icon.svg");
  assert.equal(manifestIcons.find(item => item.purpose === "maskable")?.src, "/gomarket-icon-maskable.svg");
  assert.ok(icon.includes('viewBox="0 0 64 64"'));
  assert.ok(icon.includes("#0E7C7B") && icon.includes("#FFAD4D"));
  assert.ok(maskableIcon.includes('viewBox="0 0 512 512"'));
  assert.ok(maskableIcon.includes('<rect width="512" height="512" fill="#0E7C7B"/>'));
  assert.ok(maskableIcon.includes('stroke-width="30"') && maskableIcon.includes("#FFAD4D"));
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

test("typography is preconnected and loaded once from the document head", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.ok(html.includes('rel="preconnect" href="https://fonts.googleapis.com"'));
  assert.ok(html.includes('rel="preconnect" href="https://fonts.gstatic.com"'));
  assert.ok(html.includes("Noto+Sans+Georgian"));
  assert.ok(html.includes("DM+Sans"));
  assert.ok(html.includes("Manrope"));
  assert.ok(html.includes("display=swap"));
  assert.ok(!css.includes("@import url('https://fonts.googleapis.com"));
});

test("final site-wide brand overrides use teal, navy and warm orange rather than the legacy green palette", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const start = css.indexOf("/* GoMarket global identity refresh — official green palette */");
  const end = css.indexOf("/* Admin listing moderation */", start);
  assert.ok(start >= 0 && end > start);
  const brand = css.slice(start, end);
  assert.match(brand, /--brand-deep:\s*#0E7C7B/i);
  assert.match(brand, /--brand-fresh:\s*#FFAD4D/i);
  assert.match(brand, /--brand-charcoal:\s*#0B2540/i);
  assert.match(brand, /--brand-teal:\s*var\(--brand-deep\)/i);
  assert.match(brand, /--brand-orange:\s*var\(--brand-fresh\)/i);
  assert.match(brand, /\.header-post, \.hero-post-button[\s\S]*?background: var\(--brand-fresh\)/);
  assert.match(brand, /\.sell-banner[\s\S]*?linear-gradient\(115deg, var\(--brand-deep\) 0%, var\(--brand-charcoal\) 100%\)/);
});
