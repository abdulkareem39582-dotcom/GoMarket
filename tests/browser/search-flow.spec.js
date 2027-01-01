import { test, expect } from "@playwright/test";

function listingRow(id, title, totalCount) {
  return {
    listing: {
      id,
      title,
      price: 500,
      currency: "GEL",
      city: "Batumi",
      category: "Electronics",
      condition: "Used",
      description: "Search test listing",
      photo_urls: [],
      details: { subcategory: "Mobile phone" },
      status: "active",
      created_at: "2027-01-01T00:00:00.000Z",
      expires_at: "2030-01-01T00:00:00.000Z",
      user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
    },
    total_count: totalCount
  };
}

test("search sends city, category, condition, currency, price and sort filters to the RPC", async ({ page }) => {
  const requests = [];
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ listing: null, total_count: 0 }])
    });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();

  await page.locator(".search-panel input").fill("iphone");
  const filters = page.locator(".market-filter-bar");
  await filters.getByLabel("Category").selectOption("Electronics");
  await filters.getByLabel("City").selectOption("Batumi");
  await filters.getByLabel("Condition").selectOption("Used");
  await filters.getByLabel("Currency").selectOption("USD");
  await filters.getByLabel("Min price").fill("100");
  await filters.getByLabel("Max price").fill("1000");
  await filters.getByLabel("Sort by").selectOption("price-low");

  await expect.poll(() => requests.some((body) =>
    body.p_search === "iphone" &&
    body.p_category === "Electronics" &&
    body.p_city === "Batumi" &&
    body.p_condition === "Used" &&
    body.p_currency === "USD" &&
    body.p_min_price === 100 &&
    body.p_max_price === 1000 &&
    body.p_sort === "price-low"
  )).toBe(true);

  const matched = requests.find((body) =>
    body.p_search === "iphone" &&
    body.p_category === "Electronics" &&
    body.p_city === "Batumi" &&
    body.p_condition === "Used" &&
    body.p_currency === "USD" &&
    body.p_min_price === 100 &&
    body.p_max_price === 1000 &&
    body.p_sort === "price-low"
  );
  expect(matched.p_offset).toBe(0);
  expect(matched.p_limit).toBe(24);
  await expect(page.locator(".empty-state h3")).toBeVisible();
});

test("search pagination requests the next offset and appends results without duplicates", async ({ page }) => {
  const requests = [];
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const rows = body.p_offset === 0
      ? Array.from({ length: 24 }, (_, index) => listingRow(`page-one-${index + 1}`, `Page one listing ${index + 1}`, 25))
      : [listingRow("page-two-1", "Page two listing", 25)];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await expect(page.locator(".listing-card")).toHaveCount(24);
  await expect(page.getByRole("button", { name: "Load more listings" })).toBeVisible();

  await page.getByRole("button", { name: "Load more listings" }).click();
  await expect.poll(() => requests.filter((body) => body.p_offset === 24).length).toBe(1);
  await expect(page.locator(".listing-card")).toHaveCount(25);
  expect(requests[0].p_limit).toBe(24);
  expect(requests.find((body) => body.p_offset === 24).p_limit).toBe(24);
  await expect(page.getByRole("heading", { name: "Page two listing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more listings" })).toHaveCount(0);
});

test("stale search responses cannot replace results from a newer query", async ({ page }) => {
  let oldSearchRoute = null;
  let newSearchRoute = null;
  await page.route("**/rest/v1/rpc/search_public_listings", async (route) => {
    const body = route.request().postDataJSON();
    if (body.p_search === "iphone") {
      oldSearchRoute = route;
      return;
    }
    if (body.p_search === "samsung") {
      newSearchRoute = route;
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ listing: null, total_count: 0 }])
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  const search = page.locator(".search-panel input");
  await search.fill("iphone");
  await expect.poll(() => Boolean(oldSearchRoute)).toBe(true);

  await search.fill("samsung");
  await expect.poll(() => Boolean(newSearchRoute)).toBe(true);
  await newSearchRoute.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([listingRow("samsung-current", "Samsung A55", 1)])
  });
  await expect(page.getByRole("heading", { name: "Samsung A55" })).toBeVisible();

  await oldSearchRoute.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([listingRow("iphone-stale", "iPhone 15", 1)])
  });
  await page.waitForTimeout(100);
  await expect(page.getByRole("heading", { name: "Samsung A55" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "iPhone 15" })).toHaveCount(0);
});
