import { test, expect } from "@playwright/test";

test("seller profile view/edit supports avatar upload, replacement, failure handling and hides private fields", async ({ page }) => {
  const user = {
    id: "99999999-9999-4999-8999-999999999999",
    aud: "authenticated",
    role: "authenticated",
    email: "profile-owner@example.com",
    email_confirmed_at: "2027-01-01T00:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: "Profile Owner" },
    identities: [],
    created_at: "2027-01-01T00:00:00.000Z",
    updated_at: "2027-01-01T00:00:00.000Z"
  };
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, aud: "authenticated", role: "authenticated",
    exp: now + 3600, iat: now, email: user.email
  })).toString("base64url");
  const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.ci-profile-signature`;
  let profile = {
    id: user.id,
    display_name: "Profile Owner",
    avatar_url: "https://example.supabase.co/storage/v1/object/public/listing-photos/old-avatar.png",
    bio: "A public seller introduction",
    location: "Batumi",
    phone_verified: false,
    email_verified: true,
    created_at: "2027-01-01T00:00:00.000Z",
    email: "PRIVATE_PROFILE_EMAIL_SENTINEL",
    phone: "PRIVATE_PROFILE_PHONE_SENTINEL",
    phone_number: "PRIVATE_PROFILE_PHONE_NUMBER_SENTINEL",
    private_notes: "PRIVATE_PROFILE_NOTES_SENTINEL"
  };
  const profileQueries = [];
  const profileUpdates = [];
  const storageUploads = [];
  let failNextUpload = false;
  let failNextProfileUpdate = false;

  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/storage/v1/object/listing-photos/**", async (route) => {
    storageUploads.push(route.request().url());
    if (failNextUpload) {
      failNextUpload = false;
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ message: "Synthetic storage upload failure" })
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ Key: route.request().url().split("/storage/v1/object/")[1] })
    });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/profiles**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      profileQueries.push(request.url());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(profile) });
      return;
    }
    if (request.method() === "PATCH") {
      const changes = request.postDataJSON();
      profileUpdates.push(changes);
      if (failNextProfileUpdate) {
        failNextProfileUpdate = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Synthetic profile update failure" })
        });
        return;
      }
      profile = { ...profile, ...changes };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(profile) });
      return;
    }
    await route.fulfill({ status: 405, body: "" });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:4173/#access_token=${accessToken}&expires_in=3600&refresh_token=ci-profile-refresh-token&token_type=bearer&type=signup`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "My profile" })).toBeVisible();
  await page.getByRole("button", { name: "My profile" }).click();

  const modal = page.locator(".seller-profile-modal");
  await expect(modal.getByRole("heading", { name: "My profile" })).toBeVisible();
  await expect(page.getByText(/PRIVATE_PROFILE_(EMAIL|PHONE|PHONE_NUMBER|NOTES)_SENTINEL/)).toHaveCount(0);
  expect(profileQueries.length).toBeGreaterThan(0);
  const selectedColumns = new URL(profileQueries[0]).searchParams.get("select") || "";
  expect(selectedColumns).toContain("display_name");
  expect(selectedColumns).toContain("avatar_url");
  const selectedFields = selectedColumns.split(",");
  for (const privateField of ["email", "phone", "phone_number", "private_notes", "password", "identity_document_url"]) {
    expect(selectedFields).not.toContain(privateField);
  }

  await modal.getByLabel("Display name").fill("Updated Batumi Seller");
  await modal.getByLabel("City / area").fill("Batumi Old Town");
  await modal.getByLabel("About you").fill("Updated public seller biography");
  await modal.getByLabel("Profile photo").setInputFiles({
    name: "avatar-first.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic-image-one")
  });
  await modal.getByRole("button", { name: "Save profile" }).click();
  await expect(modal.getByRole("status")).toContainText("Your seller profile has been saved.");
  expect(storageUploads).toHaveLength(1);
  expect(storageUploads[0]).toContain(`/storage/v1/object/listing-photos/${user.id}/profile-avatar-`);
  expect(profileUpdates).toHaveLength(1);
  expect(profileUpdates[0].display_name).toBe("Updated Batumi Seller");
  expect(profileUpdates[0].location).toBe("Batumi Old Town");
  expect(profileUpdates[0].bio).toBe("Updated public seller biography");
  const firstAvatarUrl = profile.avatar_url;
  expect(firstAvatarUrl).toContain(`/${user.id}/profile-avatar-`);

  await modal.getByLabel("Profile photo").setInputFiles({
    name: "avatar-second.webp",
    mimeType: "image/webp",
    buffer: Buffer.from("synthetic-image-two")
  });
  await modal.getByRole("button", { name: "Save profile" }).click();
  await expect(modal.getByRole("status")).toContainText("Your seller profile has been saved.");
  expect(storageUploads).toHaveLength(2);
  expect(profileUpdates).toHaveLength(2);
  expect(profile.avatar_url).not.toBe(firstAvatarUrl);
  expect(profile.avatar_url).toContain(`/${user.id}/profile-avatar-`);

  failNextUpload = true;
  await modal.getByLabel("Profile photo").setInputFiles({
    name: "avatar-failure.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic-image-three")
  });
  await modal.getByRole("button", { name: "Save profile" }).click();
  await expect(modal.getByRole("status")).toContainText("Could not save your seller profile. Please try again.");
  expect(storageUploads).toHaveLength(3);
  expect(profileUpdates).toHaveLength(2);

  failNextProfileUpdate = true;
  await modal.getByLabel("Profile photo").setInputFiles({
    name: "avatar-profile-update-failure.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic-image-four")
  });
  await modal.getByRole("button", { name: "Save profile" }).click();
  await expect(modal.getByRole("status")).toContainText("Could not save your seller profile. Please try again.");
  expect(storageUploads).toHaveLength(4);
  expect(profileUpdates).toHaveLength(3);
  expect(profile.avatar_url).not.toContain("avatar-profile-update-failure");
});
