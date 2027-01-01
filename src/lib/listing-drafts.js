const DRAFT_VERSION = 1;

export function getListingDraftStorageKey(userId) {
  return userId ? `gomarket:listing-draft:v${DRAFT_VERSION}:${userId}` : null;
}

export function readListingDraft(storage, userId) {
  const key = getListingDraftStorageKey(userId);
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (
      draft?.version !== DRAFT_VERSION ||
      !draft.form || typeof draft.form !== "object" || Array.isArray(draft.form) ||
      !draft.categoryDetails || typeof draft.categoryDetails !== "object" || Array.isArray(draft.categoryDetails)
    ) return null;
    return {
      form: draft.form,
      categoryDetails: draft.categoryDetails,
      savedAt: typeof draft.savedAt === "string" ? draft.savedAt : null
    };
  } catch {
    return null;
  }
}

export function writeListingDraft(storage, userId, form, categoryDetails) {
  const key = getListingDraftStorageKey(userId);
  if (!storage || !key || !form || typeof form !== "object" || !categoryDetails || typeof categoryDetails !== "object") return false;
  try {
    storage.setItem(key, JSON.stringify({
      version: DRAFT_VERSION,
      savedAt: new Date().toISOString(),
      form,
      categoryDetails
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearListingDraft(storage, userId) {
  const key = getListingDraftStorageKey(userId);
  if (!storage || !key) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
