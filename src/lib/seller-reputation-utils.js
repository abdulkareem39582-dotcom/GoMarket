const TENURE_COPY = {
  EN: { fresh: "New account", months: n => `${n} months`, years: n => `${n} years` },
  KA: { fresh: "New account", months: n => `${n} თვე`, years: n => `${n} წელი` },
  RU: { fresh: "New account", months: n => `${n} мес.`, years: n => `${n} лет` }
};

export function formatSellerTenure(createdAt, language = "EN", now = Date.now()) {
  if (!createdAt) return "";
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created) || created > now) return "";
  const days = Math.floor((now - created) / 86400000);
  const copy = TENURE_COPY[language] || TENURE_COPY.EN;
  if (days < 30) return copy.fresh;
  if (days < 365) return copy.months(Math.max(1, Math.floor(days / 30)));
  return copy.years(Math.floor(days / 365));
}
