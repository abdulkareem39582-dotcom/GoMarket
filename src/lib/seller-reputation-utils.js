const TENURE_COPY = {
  EN: { fresh: "New account", months: n => `${n} months`, years: n => `${n} years` },
  KA: { fresh: "New account", months: n => `${n} თვე`, years: n => `${n} წელი` },
  RU: { fresh: "New account", months: n => `${n} мес.`, years: n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'год' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'года' : 'лет'}` }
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
