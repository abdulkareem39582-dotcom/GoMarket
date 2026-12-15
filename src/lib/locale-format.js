export function localeForLanguage(language = "EN") {
  return language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";
}

export function formatCurrency(value, currency = "GEL", language = "EN", options = {}) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "";
  const code = currency === "USD" ? "USD" : "GEL";
  return new Intl.NumberFormat(localeForLanguage(language), {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options
  }).format(amount);
}

export function formatNumber(value, language = "EN", options = {}) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  return new Intl.NumberFormat(localeForLanguage(language), options).format(amount);
}

export function formatDate(value, language = "EN", options = {}) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleDateString(localeForLanguage(language), options);
}
