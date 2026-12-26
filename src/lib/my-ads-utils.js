export function formatListingPrice(value, currency = "GEL", language = "EN") {
  const code = currency === "USD" ? "USD" : "GEL";
  const locale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-GE" : language === "EN" ? "en-US" : language;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

export function getMyAdStatus(item, now = Date.now()) {
  if (item.status === "sold") return "Sold";
  if (isSellerPaused(item)) return "Paused";
  if (item.status === "hidden") return "Hidden";
  if (item.status === "expired") return "Expired";
  if (item.status === "active" && item.expires_at) {
    const expiryTime = new Date(item.expires_at).getTime();
    if (!Number.isFinite(expiryTime) || expiryTime <= now) return "Expired";
  }
  return item.status === "active" ? "Active" : "Hidden";
}

export function isSellerPaused(item) {
  return item?.status === "hidden"
    && item.details?._sellerPaused === true
    && item.details?._sellerPauseModerationClear === true
    && item.details?._moderationHidden !== true;
}

export function getSellerPauseUpdate(item, now = Date.now()) {
  const paused = isSellerPaused(item);
  if (!paused && item?.status !== "active") return null;

  const details = { ...(item.details || {}) };
  if (paused) {
    delete details._sellerPaused;
    delete details._sellerPauseModerationClear;
    return {
      status: "active",
      details
    };
  }

  details._sellerPaused = true;
  details._sellerPauseModerationClear = true;
  return { status: "hidden", details };
}

export function buildListingPayload(form, categoryDetails, keptPhotoUrls, uploadedPhotoUrls) {
  return {
    title: form.title.trim(),
    price: form.category === "Jobs" ? (categoryDetails.salaryMin !== "" && categoryDetails.salaryMin != null ? Number(categoryDetails.salaryMin) : Number(categoryDetails.salaryMax || 0)) : Number(form.price),
    currency: form.category === "Jobs" ? (categoryDetails.salaryCurrency === "USD" ? "USD" : "GEL") : (form.currency === "USD" ? "USD" : "GEL"),
    city: form.city,
    category: form.category,
    condition: form.condition,
    description: form.description.trim(),
    photo_urls: [...keptPhotoUrls, ...uploadedPhotoUrls],
    details: categoryDetails
  };
}

export function getListingStoragePath(publicUrl, userId) {
  try {
    const pathname = new URL(publicUrl).pathname;
    const marker = "/storage/v1/object/public/listing-photos/";
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const path = decodeURIComponent(pathname.slice(markerIndex + marker.length));
    return path.startsWith(`${userId}/`) ? path : null;
  } catch {
    return null;
  }
}

export function getRemovedListingStoragePaths(oldPhotoUrls, keptPhotoUrls, userId) {
  return [...new Set((oldPhotoUrls || [])
    .filter((url) => !(keptPhotoUrls || []).includes(url))
    .map((url) => getListingStoragePath(url, userId))
    .filter(Boolean))];
}

function collectStrings(value, output = []) {
  if (typeof value === "string") output.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => collectStrings(entry, output));
  else if (value && typeof value === "object") Object.values(value).forEach((entry) => collectStrings(entry, output));
  return output;
}

export async function cleanupRemovedListingPhotos({ supabase, listingId, updatedDetails, removedPaths }) {
  const candidates = [...new Set(removedPaths || [])];
  if (!candidates.length) return { deletedPaths: [], retainedPaths: [] };

  const referencedPaths = new Set();
  for (const value of collectStrings(updatedDetails)) {
    candidates.forEach((path) => { if (value.includes(path)) referencedPaths.add(path); });
  }

  try {
    for (let offset = 0; ; offset += 500) {
      const { data: otherListings, error } = await supabase
        .from("listings")
        .select("id,photo_urls,details")
        .neq("id", listingId)
        .range(offset, offset + 499);
      if (error) throw error;

      for (const listing of otherListings || []) {
        for (const value of collectStrings([listing.photo_urls, listing.details])) {
          candidates.forEach((path) => { if (value.includes(path)) referencedPaths.add(path); });
        }
      }
      if (!otherListings || otherListings.length < 500) break;
    }
  } catch (error) {
    // Fail closed: a failed/incomplete reference scan must never delete files.
    return { deletedPaths: [], retainedPaths: candidates, error };
  }

  const orphanPaths = candidates.filter((path) => !referencedPaths.has(path));
  if (!orphanPaths.length) return { deletedPaths: [], retainedPaths: candidates };

  // This browser-side scan is only an optimization. The Edge Function verifies
  // listing ownership, and Storage RLS performs the authoritative all-listings
  // reference check (including rows hidden by RLS).
  const { data, error } = await supabase.functions.invoke("cleanup-listing-photos", {
    body: { listing_id: listingId, paths: orphanPaths }
  });
  if (error) return { deletedPaths: [], retainedPaths: candidates, error };
  const deletedPaths = Array.isArray(data?.deleted_paths) ? data.deleted_paths : [];
  return {
    deletedPaths,
    retainedPaths: candidates.filter((path) => !deletedPaths.includes(path))
  };
}

export async function cleanupUploadedListingPhotos({ supabase, uploadedPaths }) {
  const candidates = [...new Set(uploadedPaths || [])];
  if (!candidates.length) return { deletedPaths: [], retainedPaths: [], error: null };

  const referencedPaths = new Set();
  try {
    // A listing insert/update may have committed even when the client received
    // an error. Scan every listing before deleting any newly uploaded object.
    for (let offset = 0; ; offset += 500) {
      const { data: listings, error } = await supabase
        .from("listings")
        .select("id,photo_urls,details")
        .range(offset, offset + 499);
      if (error) throw error;

      for (const listing of listings || []) {
        for (const value of collectStrings([listing.photo_urls, listing.details])) {
          candidates.forEach((path) => {
            if (value.includes(path)) referencedPaths.add(path);
          });
        }
      }
      if (!listings || listings.length < 500) break;
    }
  } catch (error) {
    // Fail closed: an incomplete reference scan must never delete uploaded files.
    return { deletedPaths: [], retainedPaths: candidates, error };
  }

  const orphanPaths = candidates.filter((path) => !referencedPaths.has(path));
  if (!orphanPaths.length) {
    return { deletedPaths: [], retainedPaths: candidates, error: null };
  }

  try {
    // The server-side Storage policy is authoritative; the client scan above
    // cannot see every hidden listing and must never authorize deletion by itself.
    const { data, error } = await supabase.functions.invoke("cleanup-listing-photos", {
      body: { listing_id: null, paths: orphanPaths }
    });
    if (error) return { deletedPaths: [], retainedPaths: candidates, error };
    const deletedPaths = Array.isArray(data?.deleted_paths) ? data.deleted_paths : [];
    return {
      deletedPaths,
      retainedPaths: candidates.filter((path) => !deletedPaths.includes(path)),
      error: null
    };
  } catch (error) {
    return { deletedPaths: [], retainedPaths: candidates, error };
  }
}

export function getActivePublicListings(listings, now = Date.now()) {
  return (listings || []).filter((item) => {
    if (item.status !== "active") return false;
    if (!item.expires_at) return true;
    const expiryTime = new Date(item.expires_at).getTime();
    return Number.isFinite(expiryTime) && expiryTime > now;
  });
}

export function buildAdminModerationUpdate(listing, status) {
  const details = { ...(listing?.details || {}) };
  // Admin moderation overrides seller pause; only an explicit admin restore
  // clears the moderation marker and makes the listing active again.
  delete details._sellerPaused;
  delete details._sellerPauseModerationClear;
  if (status === "hidden") details._moderationHidden = true;
  else delete details._moderationHidden;
  return { status, details };
}
