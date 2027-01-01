import { test, expect } from "@playwright/test";

test("listing drafts restore locally and all MVP categories publish with server-owned identity", async ({ page }) => {
  const user = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    aud: "authenticated",
    role: "authenticated",
    email: "listing-owner@example.com",
    email_confirmed_at: "2027-01-01T00:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: "Listing Owner" },
    identities: [],
    created_at: "2027-01-01T00:00:00.000Z",
    updated_at: "2027-01-01T00:00:00.000Z"
  };
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, aud: "authenticated", role: "authenticated",
    exp: now + 3600, iat: now, email: user.email
  })).toString("base64url");
  const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.ci-listing-signature`;
  const inserts = [];

  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/listings**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      return;
    }
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      inserts.push(body);
      const listing = {
        ...body,
        id: `ci-listing-${inserts.length}`,
        status: "active",
        created_at: new Date().toISOString(),
        expires_at: "2027-02-01T00:00:00.000Z"
      };
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(listing) });
      return;
    }
    await route.fulfill({ status: 405, body: "" });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:4173/#access_token=${accessToken}&expires_in=3600&refresh_token=ci-listing-refresh-token&token_type=bearer&type=signup`, { waitUntil: "domcontentloaded" });
  const openForm = async () => {
    await page.getByRole("banner").getByRole("button", { name: /Post an ad/ }).click();
    return page.locator(".modal form");
  };

  let form = await openForm();
  await form.locator('input[name="title"]').fill("Draft Samsung phone");
  await form.locator('input[name="price"]').fill("700");
  await form.locator('select[name="currency"]').selectOption("USD");
  await form.locator('select[name="subcategory"]').selectOption("Mobile phone");
  await form.locator('input[name="brand"]').fill("Samsung");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".toast")).toContainText("Draft saved on this device. Photos are not saved; add them again when you publish.");
  const draftKey = `gomarket:listing-draft:v1:${user.id}`;
  const savedDraft = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), draftKey);
  expect(savedDraft.form.title).toBe("Draft Samsung phone");
  expect(savedDraft.form.currency).toBe("USD");
  expect(savedDraft.categoryDetails.subcategory).toBe("Mobile phone");
  expect(JSON.stringify(savedDraft)).not.toContain("File");

  form = await openForm();
  await expect(form.locator('input[name="title"]')).toHaveValue("Draft Samsung phone");
  await expect(form.locator('input[name="price"]')).toHaveValue("700");
  await expect(form.locator('select[name="currency"]')).toHaveValue("USD");
  await expect(form.locator('select[name="subcategory"]')).toHaveValue("Mobile phone");
  await form.locator('button[type="submit"]').click();
  await expect(page.locator(".toast")).toContainText("Your ad has been added!");
  expect(inserts[0].user_id).toBe(user.id);
  expect(inserts[0].category).toBe("Electronics");
  expect(inserts[0].currency).toBe("USD");
  expect(inserts[0].details.subcategory).toBe("Mobile phone");
  expect(inserts[0]).not.toHaveProperty("expires_at");
  expect(inserts[0]).not.toHaveProperty("status");
  expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBeNull();

  const cases = [
    { category: "Vehicles", title: "Toyota Prius", price: "12000", currency: "GEL", city: "Batumi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Car");
      await f.locator('input[name="make"]').fill("Toyota");
      await f.locator('input[name="model"]').fill("Prius");
      await f.locator('input[name="year"]').fill("2018");
    }, verify: (row) => { expect(row.details.make).toBe("Toyota"); expect(row.details.year).toBe("2018"); } },
    { category: "Real Estate", title: "Apartment near Boulevard", price: "120000", currency: "USD", city: "Tbilisi", fill: async (f) => {
      await f.locator('select[name="listingType"]').selectOption("For sale");
      await f.locator('select[name="propertyType"]').selectOption("Apartment");
      await f.locator('input[name="areaSqm"]').fill("70");
    }, verify: (row) => { expect(row.details.listingType).toBe("For sale"); expect(row.details.propertyType).toBe("Apartment"); } },
    { category: "Electronics", title: "Samsung Galaxy S24", price: "700", currency: "GEL", city: "Batumi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Mobile phone");
    }, verify: (row) => expect(row.details.subcategory).toBe("Mobile phone") },
    { category: "Home & Garden", title: "Wooden dining table", price: "250", currency: "GEL", city: "Kutaisi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Furniture");
    }, verify: (row) => expect(row.details.subcategory).toBe("Furniture") },
    { category: "Fashion", title: "Leather jacket", price: "80", currency: "USD", city: "Batumi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Clothing");
    }, verify: (row) => expect(row.details.subcategory).toBe("Clothing") },
    { category: "Sports", title: "Road bicycle", price: "450", currency: "GEL", city: "Rustavi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Bicycle");
    }, verify: (row) => expect(row.details.subcategory).toBe("Bicycle") },
    { category: "Jobs", title: "Remote support specialist", currency: "USD", city: "Tbilisi", fill: async (f) => {
      await f.locator('input[name="companyName"]').fill("Example Ltd");
      await f.locator(".employer-confirm input").check();
      await f.locator('select[name="salaryCurrency"]').selectOption("USD");
      await f.locator('input[name="salaryMin"]').fill("1500");
      await f.locator('input[name="salaryMax"]').fill("2500");
    }, verify: (row) => { expect(row.currency).toBe("USD"); expect(row.price).toBe(1500); expect(row.details.salaryMin).toBe("1500"); } },
    { category: "Services", title: "Home repair service", price: "50", currency: "GEL", city: "Batumi", fill: async (f) => {
      await f.locator('select[name="subcategory"]').selectOption("Home repair");
    }, verify: (row) => expect(row.details.subcategory).toBe("Home repair") }
  ];

  for (const item of cases) {
    form = await openForm();
    const previousInsertCount = inserts.length;
    await form.locator('input[name="title"]').fill(item.title);
    await form.locator('select[name="category"]').selectOption(item.category);
    await expect(form.locator('select[name="category"]')).toHaveValue(item.category);
    if (item.category !== "Jobs") {
      await form.locator('input[name="price"]').fill(item.price);
      await form.locator('select[name="currency"]').selectOption(item.currency);
      await form.locator('select[name="condition"]').selectOption("New");
    }
    if (item.category === "Jobs") {
      await form.locator('select[name="salaryCurrency"]').selectOption(item.currency);
    }
    await form.locator('select[name="city"]').selectOption(item.city);
    await form.locator('textarea[name="description"]').fill(`Test description for ${item.category}`);
    await item.fill(form);
    await expect(form.locator(":invalid")).toHaveCount(0);
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => inserts.length).toBe(previousInsertCount + 1);
    await expect(page.locator(".toast")).toContainText("Your ad has been added!");
    const row = inserts[inserts.length - 1];
    expect(row.user_id).toBe(user.id);
    expect(row.category).toBe(item.category);
    expect(row.currency).toBe(item.currency);
    expect(row.status).toBeUndefined();
    expect(row.expires_at).toBeUndefined();
    item.verify(row);
  }

  expect(inserts).toHaveLength(9);
});
