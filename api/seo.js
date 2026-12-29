const DEFAULT_SITE_URL = "https://go-market-one.vercel.app";
const CATEGORY_BY_SLUG = {
  vehicles: "Vehicles",
  "real-estate": "Real Estate",
  electronics: "Electronics",
  "home-garden": "Home & Garden",
  fashion: "Fashion",
  sports: "Sports",
  jobs: "Jobs",
  services: "Services"
};
const SLUG_BY_CATEGORY = Object.fromEntries(
  Object.entries(CATEGORY_BY_SLUG).map(([slug, category]) => [category, slug])
);
const LISTING_SELECT = "id,title,city,category,description,price,currency,condition,photo_urls,created_at,expires_at,details";

function safeDeploymentOrigin(value) {
  if (typeof value !== "string" || !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(value)) return "";
  return "https://" + value;
}

function siteUrl() {
  return safeDeploymentOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) || DEFAULT_SITE_URL;
}

function appOrigin() {
  // Use the canonical public shell. VERCEL_URL can point to a protected preview
  // deployment, whose authentication wrapper is not the GoMarket HTML template.
  return siteUrl();
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function slugify(value) {
  return String(value || "listing").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "listing";
}

function safeImage(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function listingUrl(item) {
  return siteUrl() + "/ad/" + encodeURIComponent(String(item.id)) + "/" + slugify(item.title);
}

function getSupabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
    key: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
  };
}

async function queryListings(params) {
  const config = getSupabaseConfig();
  if (!config.url || !config.key) throw new Error("Public Supabase configuration is missing");
  const endpoint = new URL("/rest/v1/listings", config.url);
  endpoint.search = params.toString();
  const response = await fetch(endpoint, {
    headers: { apikey: config.key, Authorization: "Bearer " + config.key, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Could not load public listings (" + response.status + ")");
  return response.json();
}

function replaceMeta(html, attribute, key, value) {
  const escaped = escapeHtml(value);
  const pattern = new RegExp('<meta\\s+' + attribute + '=[\\x22\\x27]' + key + '[\\x22\\x27][^>]*>', "i");
  const tag = '<meta ' + attribute + '="' + key + '" content="' + escaped + '" />';
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", "    " + tag + "\n  </head>");
}

function buildPage(template, options) {
  let html = template.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + escapeHtml(options.title) + "</title>");
  html = replaceMeta(html, "name", "description", options.description);
  html = replaceMeta(html, "name", "robots", "index, follow, max-image-preview:large");
  html = replaceMeta(html, "property", "og:type", options.type || "website");
  html = replaceMeta(html, "property", "og:url", options.url);
  html = replaceMeta(html, "property", "og:title", options.title);
  html = replaceMeta(html, "property", "og:description", options.description);
  html = replaceMeta(html, "property", "og:image", options.image || siteUrl() + "/gomarket-logo.svg");
  html = replaceMeta(html, "name", "twitter:card", "summary_large_image");
  html = replaceMeta(html, "name", "twitter:title", options.title);
  html = replaceMeta(html, "name", "twitter:description", options.description);
  const canonicalTag = '<link rel="canonical" href="' + escapeHtml(options.url) + '" />';
  const canonicalPattern = /<link\s+rel=["']canonical["'][^>]*>/i;
  html = canonicalPattern.test(html) ? html.replace(canonicalPattern, canonicalTag) : html.replace("</head>", "    " + canonicalTag + "\n  </head>");
  html = html.replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i, "");
  const jsonLd = JSON.stringify(options.schema).replace(/</g, "\\u003c");
  html = html.replace("</head>", '<script type="application/ld+json">' + jsonLd + "</script>\n  </head>");
  html = html.replace('<div id="root"></div>', '<div id="root">' + options.body + "</div>");
  return html;
}

function formatPrice(item) {
  if (item.category === "Jobs") return "Salary details available on GoMarket";
  const amount = Number(item.price);
  if (!Number.isFinite(amount) || amount <= 0) return "Price on request";
  const currency = item.currency === "USD" ? "USD" : "GEL";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

function renderListing(item) {
  const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
  const title = escapeHtml(item.title || "GoMarket listing");
  const city = escapeHtml(item.city || "Georgia");
  const category = escapeHtml(item.category || "Classifieds");
  const description = escapeHtml(item.description || "Contact the seller for more information.");
  const categorySlug = SLUG_BY_CATEGORY[item.category];
  const categoryLink = categorySlug
    ? '<a href="/category/' + categorySlug + '">' + category + "</a>"
    : category;
  const appLink = "/?listing=" + encodeURIComponent(String(item.id));
  const imageMarkup = image
    ? '<img src="' + escapeHtml(image) + '" alt="' + title + '" width="720" loading="eager" style="max-width:100%;height:auto;border-radius:16px" />'
    : "";
  return '<article><p><a href="/">GoMarket</a> / ' + categoryLink + "</p>" +
    (imageMarkup ? "<figure>" + imageMarkup + "</figure>" : "") +
    "<h1>" + title + "</h1><p><strong>" + escapeHtml(formatPrice(item)) + "</strong></p>" +
    "<p>📍 " + city + ", Georgia · " + category + " · " + escapeHtml(item.condition || "Used") + "</p>" +
    "<p>" + description + "</p><p><a href=\"" + appLink + "\">View listing and contact seller on GoMarket</a></p></article>";
}

function renderCategory(category, listings) {
  const isJobs = category === "Jobs";
  const title = isJobs ? "Jobs in Georgia" : "Buy and Sell " + category + " in Georgia";
  const intro = isJobs
    ? "Find job opportunities across Georgia. Explore vacancies from employers in Batumi, Tbilisi, Kutaisi and other cities on GoMarket."
    : "Browse " + category.toLowerCase() + " for sale across Georgia. Discover local listings from sellers in Batumi, Tbilisi, Kutaisi and other cities on GoMarket.";
  const cards = listings.map(item => {
    const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
    const appLink = "/?listing=" + encodeURIComponent(String(item.id));
    return '<article style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid #ddd">' +
      (image ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(item.title) + '" width="120" height="100" loading="lazy" style="object-fit:cover;border-radius:10px" />' : "") +
      '<div><h2><a href="' + escapeHtml(listingUrl(item)) + '">' + escapeHtml(item.title) + "</a></h2>" +
      "<p><strong>" + escapeHtml(formatPrice(item)) + "</strong> · " + escapeHtml(item.city || "Georgia") + "</p>" +
      "<p>" + escapeHtml(String(item.description || "").slice(0, 180)) + "</p>" +
      '<p><a href="' + escapeHtml(appLink) + '">Open listing on GoMarket</a></p></div></article>';
  }).join("");
  return {
    title: title + " | GoMarket",
    description: intro,
    body: '<main><p><a href="/">GoMarket — Marketplace in Georgia</a></p><h1>' + escapeHtml(title) + "</h1><p>" + escapeHtml(intro) + "</p>" +
      (cards || "<p>No active listings in this category yet. Check back soon or browse all GoMarket listings.</p>") + "</main>"
  };
}

function fallbackPage(title, message, status = 404) {
  return {
    status,
    html: '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      escapeHtml(title) + '</title><meta name="robots" content="noindex,nofollow"></head><body><main><h1>' +
      escapeHtml(title) + "</h1><p>" + escapeHtml(message) + '</p><p><a href="/">GoMarket home</a></p></main></body></html>'
  };
}

function sendFallback(res, fallback) {
  res.status(fallback.status);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", fallback.status === 404 ? "public, s-maxage=60" : "no-store");
  res.end(fallback.html);
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).end("Method Not Allowed");
  }

  const requestUrl = new URL(req.url, siteUrl());
  const type = requestUrl.searchParams.get("type");
  let template;
  try {
    const shellResponse = await fetch(appOrigin() + "/");
    if (!shellResponse.ok) throw new Error("Could not load the GoMarket app shell");
    template = await shellResponse.text();
  } catch {
    return sendFallback(res, fallbackPage("GoMarket temporarily unavailable", "Please visit the homepage and try again.", 503));
  }

  try {
    if (type === "ad") {
      const id = requestUrl.searchParams.get("id") || "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return sendFallback(res, fallbackPage("Listing not found | GoMarket", "This listing could not be found."));
      }
      const now = new Date().toISOString();
      const params = new URLSearchParams({
        select: LISTING_SELECT,
        id: "eq." + id,
        status: "eq.active",
        or: "(expires_at.is.null,expires_at.gt." + now + ")",
        limit: "1"
      });
      const item = (await queryListings(params))?.[0];
      if (!item) return sendFallback(res, fallbackPage("Listing not found | GoMarket", "This listing is no longer available."));
      const title = (item.title || "Listing") + " in " + (item.city || "Georgia") + " | GoMarket";
      const description = String(item.description || ("Find " + item.title + " in " + (item.city || "Georgia") + " on GoMarket."))
        .replace(/\s+/g, " ").slice(0, 155);
      const url = listingUrl(item);
      const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
      const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: title,
        description,
        url,
        inLanguage: ["en", "ka", "ru"],
        breadcrumb: {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "GoMarket", item: siteUrl() + "/" },
            { "@type": "ListItem", position: 2, name: item.category || "Classifieds", item: siteUrl() + (SLUG_BY_CATEGORY[item.category] ? "/category/" + SLUG_BY_CATEGORY[item.category] : "/") },
            { "@type": "ListItem", position: 3, name: item.title, item: url }
          ]
        }
      };
      const html = buildPage(template, {
        title, description, url, image, type: "product", schema, body: renderListing(item)
      });
      res.status(200);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      return req.method === "HEAD" ? res.end() : res.end(html);
    }

    if (type === "category") {
      const slug = requestUrl.searchParams.get("slug") || "";
      const category = CATEGORY_BY_SLUG[slug];
      if (!category) return sendFallback(res, fallbackPage("Category not found | GoMarket", "This category could not be found."));
      const now = new Date().toISOString();
      const params = new URLSearchParams({
        select: LISTING_SELECT,
        category: "eq." + category,
        status: "eq.active",
        or: "(expires_at.is.null,expires_at.gt." + now + ")",
        order: "created_at.desc",
        limit: "30"
      });
      const listings = await queryListings(params) || [];
      const page = renderCategory(category, listings);
      const url = siteUrl() + "/category/" + slug;
      const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: page.title,
        description: page.description,
        url,
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: listings.length,
          itemListElement: listings.map((item, index) => ({
            "@type": "ListItem", position: index + 1, url: listingUrl(item), name: item.title
          }))
        }
      };
      const html = buildPage(template, {
        title: page.title, description: page.description, url,
        image: siteUrl() + "/gomarket-logo.svg", schema, body: page.body
      });
      res.status(200);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      return req.method === "HEAD" ? res.end() : res.end(html);
    }

    return sendFallback(res, fallbackPage("GoMarket", "Browse local listings across Georgia."));
  } catch (error) {
    console.error("GoMarket SEO page error:", error?.message || "unknown");
    return sendFallback(res, fallbackPage("GoMarket temporarily unavailable", "Please try again shortly.", 503));
  }
}
