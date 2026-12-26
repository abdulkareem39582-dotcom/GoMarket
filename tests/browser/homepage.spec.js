import { test, expect } from "@playwright/test";

test("homepage renders without the application error screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });

  await expect(page).toHaveTitle(/GoMarket/i);
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect(page.locator("#root")).toContainText(/GoMarket|Georgia/i);
  await expect(page.getByRole("alert")).toHaveCount(0);
  const hero = page.locator(".hero-photo");
  await expect(hero).toHaveAttribute("src", "/marketplace-hero.svg");
  await expect.poll(() => hero.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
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
  const filterDialog = page.getByRole("dialog", { name: /filters/i });
  await expect(filterDialog).toBeVisible();
  await expect(filterShortcut).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await expect(filterDialog.locator("button, input, select").first()).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(filterDialog).toBeHidden();
  await expect(filterShortcut).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
  await expect(filterShortcut).toBeFocused();

  await filterShortcut.click();
  await expect(filterDialog).toBeVisible();
  await page.locator(".filter-drawer-backdrop").click({ position: { x: 5, y: 5 } });
  await expect(filterDialog).toBeHidden();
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


test("keyboard users can activate the skip link to reach main content", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  const skipLink = page.getByRole("link", { name: /skip to main content/i });
  await expect(skipLink).toHaveAttribute("href", "#main-content");
  await skipLink.focus();
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

test("search landmarks have distinct accessible names", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("search", { name: /quick search/i })).toBeVisible();
  await expect(page.getByRole("search", { name: /search listings/i })).toBeVisible();
});


test("welcome dialog traps keyboard focus and Escape closes the dialog", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog", { name: /account/i });
  await expect(dialog).toBeVisible();
  const focusable = dialog.locator('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
  const first = focusable.first();
  const last = focusable.last();
  await first.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("document title and main heading are accessible", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/GoMarket/i);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});


test("all homepage category illustrations load successfully", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.locator(".category-section").scrollIntoViewIfNeeded();

  const illustrations = page.locator(".category-tile .category-thumb img");
  await expect(illustrations).toHaveCount(9);
  await expect.poll(() => illustrations.evaluateAll(images =>
    images.every(image => image.complete && image.naturalWidth > 0)
  )).toBe(true);
});


test("mobile header controls stay visible and inside the viewport in all supported languages", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  for (const language of ["EN", "KA", "RU"]) {
    await page.locator("#language").selectOption(language);

    for (const width of [320, 360, 375, 390, 414]) {
      await page.setViewportSize({ width, height: 844 });
      const controls = page.locator(
        ".top-actions .city-select, " +
        ".top-actions .language-select, " +
        ".top-actions .install-app-button, " +
        ".top-actions > button.secondary-button"
      );
      await expect(controls.first()).toBeVisible();

      const positions = await controls.evaluateAll(elements => elements
        .filter(element => getComputedStyle(element).display !== "none")
        .map(element => {
          const rect = element.getBoundingClientRect();
          return {
            label: element.getAttribute("aria-label") || element.textContent.trim(),
            left: rect.left,
            right: rect.right,
            width: rect.width,
            visible: rect.width > 0 && rect.height > 0
          };
        }));

      expect(positions.length, language + " should expose the mobile header controls").toBeGreaterThanOrEqual(4);
      for (const position of positions) {
        expect(position.visible, language + " control should be visible: " + position.label).toBe(true);
        expect(position.left, language + " control should not extend past the left edge: " + position.label).toBeGreaterThanOrEqual(-1);
        expect(position.right, language + " control should not extend past the right edge: " + position.label).toBeLessThanOrEqual(width + 1);
      }

      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth
      }));
      expect(Math.max(dimensions.document, dimensions.body), language + " horizontal overflow at " + width + "px")
        .toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  }
});

test("authentication modal fails closed when the CAPTCHA site key is not configured", async ({ page }) => {
  const authRequests = [];
  page.on("request", request => {
    if (request.url().includes("/auth/v1/")) authRequests.push(request.url());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.getByRole("button", { name: /log in \/ sign up/i }).click();

  const dialog = page.getByRole("dialog", { name: /account/i });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".gomarket-captcha")).toContainText(/security check is temporarily unavailable/i);
  await expect(dialog.getByRole("button", { name: /^log in$/i })).toBeDisabled();
  await expect(page.locator('script[src*="challenges.cloudflare.com/turnstile"]')).toHaveCount(0);

  await dialog.getByRole("button", { name: /^sign up$/i }).click();
  await expect(dialog.getByRole("heading", { name: /create your gomarket account/i })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^create account$/i })).toBeDisabled();

  await dialog.getByRole("button", { name: /log in/i }).click();
  await expect(dialog.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  await dialog.getByRole("button", { name: /forgot password/i }).click();
  await expect(dialog.getByRole("heading", { name: /reset your password/i })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /send reset email/i })).toBeDisabled();

  expect(authRequests).toEqual([]);
});

test("authentication password visibility control remains keyboard and screen-reader accessible", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.getByRole("button", { name: /log in \/ sign up/i }).click();

  const dialog = page.getByRole("dialog", { name: /account/i });
  const password = dialog.locator('input[autocomplete="current-password"]');
  const toggle = dialog.getByRole("button", { name: "Show password" });
  await password.fill("TestPassword123!");
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await expect(dialog.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "password");
});
