import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("native Android back button closes the top-most GoMarket surface before exiting", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /CapacitorApp\.addListener\("backButton"/);
  const order = ["showPhotoViewer", "showAccessibility", "showNotifications", "reportingListing", "sellerProfileId", "showMessages", "showAdmin", "showSupport", "showHelp", "showForm", "selectedListing", "showMyAds", "showAuth", "showFavorites", "CapacitorApp.exitApp"];
  let last = -1;
  for (const token of order) {
    const next = app.indexOf(token, app.indexOf('CapacitorApp.addListener("backButton"'));
    assert.ok(next > last, `Expected ${token} after previous back action`);
    last = next;
  }
  assert.match(app, /Capacitor\.isNativePlatform\(\)/);
});

test("native status bar and branded splash are configured", async () => {
  const main = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));
  assert.match(main, /StatusBar\.setStyle\(\{ style: Style\.Light \}\)/);
  assert.equal(config.plugins.SplashScreen.launchAutoHide, true);
  assert.equal(config.plugins.SplashScreen.backgroundColor, "#F5F7F2");
  assert.equal(config.plugins.SplashScreen.launchShowDuration, 1200);
});

test("native icons and splash assets can be generated from the shared GoMarket mark", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const logo = await readFile(new URL("../assets/logo.svg", import.meta.url), "utf8");
  assert.equal(pkg.dependencies["@capacitor/app"], "9.0.2");
  assert.equal(pkg.dependencies["@capacitor/status-bar"], "9.0.2");
  assert.equal(pkg.dependencies["@capacitor/splash-screen"], "9.0.2");
  assert.equal(pkg.devDependencies["@capacitor/assets"], "4.0.0");
  assert.match(pkg.scripts["cap:assets"], /@capacitor\/assets generate/);
  assert.match(logo, /viewBox="0 0 512 512"/);
  assert.match(logo, /#19B96B/);
});

test("push notification rollout documents secure provider prerequisites rather than embedding secrets", async () => {
  const docs = await readFile(new URL("../docs/mobile-app.md", import.meta.url), "utf8");
  assert.match(docs, /Firebase project/);
  assert.match(docs, /Apple Push Notification service credentials/);
  assert.match(docs, /secure server-side sender/);
  assert.match(docs, /Do not put Firebase service-account keys or APNs private keys in the client app/);
});
