const ACCOUNT_AGE_COPY = {
  EN: { new: "New account", months: n => `${n} months`, years: n => `${n} years` },
  KA: { new: "ახალი ანგარიში", months: n => `${n} თვე`, years: n => `${n} წელი` },
  RU: { new: "Новый аккаунт", months: n => `${n} мес.`, years: n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "год" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "года" : "лет"}` }
};

export function formatAccountAge(createdAt, language = "EN", now = Date.now()) {
  if (!createdAt) return null;
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created) || created > now) return null;
  const days = Math.floor((now - created) / 86400000);
  const copy = ACCOUNT_AGE_COPY[language] || ACCOUNT_AGE_COPY.EN;
  if (days < 30) return copy.new;
  if (days < 365) return copy.months(Math.max(1, Math.floor(days / 30)));
  return copy.years(Math.floor(days / 365));
}

export const LISTING_REPORT_REASONS = Object.freeze([
  "scam", "counterfeit", "prohibited_item", "misleading", "duplicate", "wrong_category", "harassment", "other"
]);

export const USER_REPORT_REASONS = Object.freeze([
  "spam", "scam_fraud", "harassment", "threats", "other"
]);

export function validateReportPayload(payload, allowedReasons) {
  if (!payload || typeof payload !== "object") return { valid: false, error: "invalid_payload" };
  const { targetId, reporterId, reason, details = "" } = payload;
  if (typeof targetId !== "string" || !targetId.trim() ||
      typeof reporterId !== "string" || !reporterId.trim()) {
    return { valid: false, error: "missing_identity" };
  }
  if (!Array.isArray(allowedReasons) || !allowedReasons.includes(reason)) {
    return { valid: false, error: "invalid_reason" };
  }
  if (typeof details !== "string" || details.length > 1000) {
    return { valid: false, error: "invalid_details" };
  }
  return { valid: true, value: { targetId, reporterId, reason, details: details.trim() } };
}

export function transitionModerationState(current, action, actorIsAdmin, reason = "", now = new Date().toISOString()) {
  if (actorIsAdmin !== true) return { ok: false, error: "admin_required", state: current ?? null };
  if (!current || typeof current !== "object") return { ok: false, error: "missing_state", state: current ?? null };
  if (action === "suspend") {
    if (current.status === "suspended") return { ok: false, error: "already_suspended", state: current };
    if (current.status === "permanently_banned") return { ok: false, error: "already_permanently_banned", state: current };
    return { ok: true, state: { ...current, status: "suspended", reason: String(reason).trim(), suspended_at: now } };
  }
  if (action === "restore") {
    if (!["suspended", "permanently_banned"].includes(current.status)) return { ok: false, error: "not_suspended", state: current };
    return { ok: true, state: { ...current, status: "active", reason: null, suspended_at: null, restored_at: now } };
  }
  return { ok: false, error: "unsupported_action", state: current };
}
