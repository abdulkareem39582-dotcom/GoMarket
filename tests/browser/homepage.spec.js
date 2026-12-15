import { test, expect } from "@playwright/test";

test("homepage renders without the application error screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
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

test("keyboard users can activate the skip link to reach main content", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  // Dismiss the first-visit welcome dialog before testing the page-level skip link.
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
