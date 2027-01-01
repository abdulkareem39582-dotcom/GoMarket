import React from "react";
import { formatListingPrice, getMyAdStatus, isSellerPaused } from "./lib/my-ads-utils.js";

export default function MyAdRow({
  item, language = "EN", ui = (value) => value, onRenew, onPause,
  onSold, onRelist, onReactivate, onEdit, onDelete, now = Date.now()
}) {
  const statusLabel = getMyAdStatus(item, now);
  const expiryTime = item.expires_at ? new Date(item.expires_at).getTime() : null;
  const hasValidExpiry = Number.isFinite(expiryTime);
  const daysRemaining = statusLabel === "Active" && hasValidExpiry && expiryTime > now
    ? Math.floor((expiryTime - now) / 86400000)
    : null;
  const priceLabel = item.category === "Jobs"
    ? (item.details?.salaryMin || item.details?.salaryMax
      ? `${item.details?.salaryMin || "—"}–${item.details?.salaryMax || "—"} ₾ / ${ui(item.details?.salaryPeriod || "Monthly")}`
      : ui("Salary negotiable"))
    : formatListingPrice(item.price, item.currency);
  const sellerPaused = isSellerPaused(item);
  const canManageStatus = item.status === "active" || sellerPaused || item.status === "sold";
  const dateLocale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";

  return React.createElement("article", { className: "my-ad-row", "data-testid": "my-ad-row" },
    React.createElement("div", { className: "my-ad-thumb" },
      item.photo_urls?.[0]
        ? React.createElement("img", { src: item.photo_urls[0], alt: "" })
        : React.createElement("span", null, item.emoji || "📦")
    ),
    React.createElement("div", { className: "my-ad-details" },
      React.createElement("strong", null, item.title),
      React.createElement("span", null, `${priceLabel} · ${item.city}`),
      React.createElement("span", { className: `my-ad-status status-${statusLabel.toLowerCase()}` }, ui(statusLabel)),
      React.createElement("small", null, `👁 ${item.viewCount || 0} ${ui("views")}`),
      item.status === "active" && daysRemaining !== null
        ? React.createElement("small", null, daysRemaining === 0
          ? ui("Expires today")
          : ui("Expires in {days} days").replace("{days}", String(daysRemaining)))
        : null,
      hasValidExpiry
        ? React.createElement("small", null, `${ui("Expires")}: ${new Date(expiryTime).toLocaleDateString(dateLocale)}`)
        : null
    ),
    React.createElement("div", { className: "my-ad-actions" },
      statusLabel === "Expired" || statusLabel === "Active"
        ? React.createElement("button", { className: "secondary-button", onClick: () => onRenew(item) }, ui("Renew 30 days"))
        : null,
      statusLabel === "Active"
        ? React.createElement("button", { className: "secondary-button", onClick: () => onPause(item) }, ui("Pause"))
        : null,
      sellerPaused
        ? React.createElement("button", { className: "secondary-button", onClick: () => onReactivate(item) }, ui("Reactivate"))
        : null,
      item.status === "active" || sellerPaused
        ? React.createElement("button", { className: "secondary-button", onClick: () => onSold(item) }, ui("Mark sold"))
        : null,
      item.status === "sold"
        ? React.createElement("button", { className: "secondary-button", onClick: () => onRelist(item) }, ui("Relist"))
        : null,
      canManageStatus
        ? React.createElement("button", { className: "secondary-button", onClick: () => onEdit(item) }, ui("Edit"))
        : null,
      React.createElement("button", { className: "danger-button", onClick: () => onDelete(item) }, ui("Delete"))
    )
  );
}
