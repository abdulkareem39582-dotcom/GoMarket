import { test, expect } from "@playwright/test";

// Keep CI's configured CAPTCHA site key deterministic without loading Cloudflare.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.turnstile = {
      render() { return "ci-no-token-widget"; },
      reset() {},
      remove() {}
    };
  });
});

// These browser checks use CI placeholder credentials and exercise client-side UI only.

test("homepage renders without the application error screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ listing: null, total_count: 0 }])
    });
  });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });

  await expect(page).toHaveTitle(/GoMarket/i);
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect(page.locator("#root")).toContainText(/GoMarket|Georgia/i);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("homepage does not overflow mobile, tablet, and desktop widths", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });

  for (const width of [320, 360, 375, 390, 414, 430, 768, 820, 860, 1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));

    expect(
      Math.max(dimensions.document, dimensions.body),
      `horizontal overflow at viewport width ${width}px`
    ).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
});

test("mobile navigation and filter shortcut remain usable at phone widths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  // First-time visitors see the welcome/sign-in prompt; dismiss it as a guest
  // so the test exercises the actual marketplace controls underneath.
  await page.locator(".welcome-guest-button").click();

  const navigation = page.getByRole("navigation", { name: /main navigation/i });
  await expect(navigation).toBeVisible();
  for (const label of ["Home", "Saved", "Sell", "Messages", "Account"]) {
    await expect(navigation.getByRole("button", { name: new RegExp(label, "i") })).toBeVisible();
  }

  const filterShortcut = page.locator(".mobile-filter-jump");
  await expect(filterShortcut).toBeVisible();
  await filterShortcut.click();
  await expect(page.locator(".market-filter-bar")).toBeInViewport();
});

test("tablet and desktop keep primary header visible without mobile bottom navigation", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });

  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".topbar")).toBeVisible();
    await expect(page.locator(".mobile-bottom-nav")).toBeHidden();
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth
    }));
    expect(dimensions.document, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
});


test("language selector switches marketplace search copy across all supported languages", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  const language = page.locator("#language");
  const search = page.locator(".search-panel input");
  await language.selectOption("KA");
  await expect(search).toHaveAttribute("placeholder", /მოძებნე პროდუქტები/);
  await language.selectOption("RU");
  await expect(search).toHaveAttribute("placeholder", /Поиск товаров/);
  await language.selectOption("EN");
  await expect(search).toHaveAttribute("placeholder", /Search products/);
});

test("marketplace search and core filters accept user input without layout failure", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  const search = page.locator(".search-panel input");
  await search.fill("iPhone");
  await expect(search).toHaveValue("iPhone");

  const filters = page.locator(".market-filter-bar select");
  await filters.nth(0).selectOption("Electronics");
  await filters.nth(1).selectOption("Batumi");
  await filters.nth(2).selectOption("Used");
  await expect(filters.nth(0)).toHaveValue("Electronics");
  await expect(filters.nth(1)).toHaveValue("Batumi");
  await expect(filters.nth(2)).toHaveValue("Used");

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  expect(Math.max(dimensions.document, dimensions.body)).toBeLessThanOrEqual(dimensions.viewport + 1);
});


test("authentication panel exposes login, signup, and password-reset states without bypassing CAPTCHA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.getByRole("button", { name: /log in \/ sign up/i }).click();

  const panel = page.locator(".auth-panel");
  await expect(panel.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(panel.locator('input[type="email"]')).toBeVisible();
  await expect(panel.locator('input[type="password"]')).toBeVisible();
  await expect(panel.locator('button[type="submit"]')).toBeDisabled();

  await panel.getByRole("button", { name: "Sign up" }).click();
  await expect(panel.getByRole("heading", { name: "Create your GoMarket account" })).toBeVisible();
  await expect(panel.getByText("Your name")).toBeVisible();
  await expect(panel.locator('input[type="password"]')).toHaveAttribute("minlength", "8");
  await expect(panel.locator('button[type="submit"]')).toBeDisabled();

  await panel.getByRole("button", { name: "Log in" }).first().click();
  await panel.getByRole("button", { name: "Forgot password?" }).click();
  await expect(panel.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await expect(panel.locator('input[type="email"]')).toBeVisible();
  await expect(panel.locator('input[type="password"]')).toHaveCount(0);
  await expect(panel.locator('button[type="submit"]')).toBeDisabled();
  await panel.getByRole("button", { name: "Back to login" }).click();
  await expect(panel.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("authentication dialog traps keyboard focus and restores the opener on close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  const opener = page.getByRole("button", { name: /log in \/ sign up/i });
  await opener.click();

  const dialog = page.getByRole("dialog", { name: /account/i });
  const close = dialog.locator(".welcome-auth-close");
  const guest = dialog.locator(".welcome-guest-button");
  await expect(dialog).toBeVisible();

  // Tab from the last control wraps to the first; Shift+Tab wraps in reverse.
  await guest.focus();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(guest).toBeFocused();

  // Programmatic focus outside the active dialog is redirected back inside.
  await page.locator("#main-content").evaluate(element => element.focus());
  await expect(dialog.locator(":focus")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("public support page loads without authentication and switches language", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/support", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("heading", { name: "GoMarket Support" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Email customer support/ })).toHaveAttribute("href", /^mailto:gomarket\.ge@gmail\.com/);
  await page.getByRole("combobox", { name: "Language" }).selectOption("KA");
  await expect(page.getByRole("heading", { name: "GoMarket მხარდაჭერა" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ka");
  await expect(page.getByRole("link", { name: "GoMarket-ზე დაბრუნება" })).toHaveAttribute("href", "/");
});


test("public support is reachable from the guest homepage footer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.getByRole("link", { name: "Public support" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:4173/support");
  await expect(page.getByRole("heading", { name: "GoMarket Support" })).toBeVisible();
});

test("malformed listing query IDs never trigger a Supabase listing lookup", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const malformedLookups = [];
  await page.route("**/rest/v1/listings**", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.searchParams.get("id") === "eq.not-a-uuid") {
      malformedLookups.push(requestUrl.toString());
      await route.abort();
      return;
    }
    await route.continue();
  });

  await page.goto("http://127.0.0.1:4173/?listing=not-a-uuid", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect(page.locator(".welcome-guest-button")).toBeVisible();
  await page.waitForTimeout(300);

  expect(malformedLookups, "invalid listing IDs must be rejected before a Supabase request").toHaveLength(0);
});

test("marketplace shows a stable empty state when public search returns no listings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let searchCalls = 0;
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    searchCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ listing: null, total_count: 0 }])
    });
  });

  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await expect(page.locator(".empty-state h3")).toBeVisible();
  await expect(page.locator(".listing-card")).toHaveCount(0);
  expect(searchCalls).toBeGreaterThan(0);
});

test("public listing search failure shows an error and retry can recover to a true empty state", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let searchCalls = 0;
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    searchCalls += 1;
    if (searchCalls === 1) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ code: "PGRST000", message: "Temporary search failure" })
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ listing: null, total_count: 0 }])
    });
  });

  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  const errorState = page.getByRole("alert");
  await expect(errorState).toContainText("We could not load listings");
  await errorState.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".empty-state h3")).toContainText("No listings found");
  expect(searchCalls).toBe(2);
});
