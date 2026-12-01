const SITE_URL = "https://go-market-one.vercel.app";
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

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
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
  return SITE_URL + "/ad/" + encodeURIComponent(String(item.id)) + "/" + slugify(item.title);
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
  const response = await fetch(config.url.replace(/\/$/, "") + "/rest/v1/listings?" + params.toString(), {
    headers: { apikey: config.key, Authorization: "Bearer " + config.key, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Could not load public listings (" + response.status + ")");
  return response.json();
}

function replaceMeta(html, attribute, key, value) {
  const escaped = String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const pattern = new RegExp("<meta\\s+" + attribute + "=[\"']" + key + "[\"'][^>]*>", "i");
  const tag = '<meta ' + attribute + '="' + key + '" content="' + escaped + '" />';
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", "    " + tag + "\n  </head>");
}

function buildPage(template, options) {
  let html = template;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + escapeHtml(options.title) + "</title>");
  html = replaceMeta(html, "name", "description", options.description);
  html = replaceMeta(html, "name", "robots", options.robots || "index, follow, max-image-preview:large");
  html = replaceMeta(html, "property", "og:type", options.type || "website");
  html = replaceMeta(html, "property", "og:url", options.url);
  html = replaceMeta(html, "property", "og:title", options.title);
  html = replaceMeta(html, "property", "og:description", options.description);
  html = replaceMeta(html, "property", "og:image", options.image || SITE_URL + "/gomarket-logo.svg");
  html = replaceMeta(html, "name", "twitter:title", options.title);
  html = replaceMeta(html, "name", "twitter:description", options.description);
  const canonicalTag = '<link rel="canonical" href="' + escapeHtml(options.url) + '" />';
  const canonicalPattern = /<link\s+rel=["']canonical["'][^>]*>/i;
  html = canonicalPattern.test(html) ? html.replace(canonicalPattern, canonicalTag) : html.replace("</head>", "    " + canonicalTag + "\n  </head>");
  html = html.replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i, "");
  html = html.replace("</head>", '<script type="application/ld+json">' + JSON.stringify(options.schema).replace(/</g, String.fromCharCode(92) + "u003c") + "</script>\n  </head>");
  html = html.replace('<div id="root"></div>', '<div id="root">' + options.body + "</div>");
  return html;
}

function renderListing(item) {
  const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
  const title = escapeHtml(item.title || "GoMarket listing");
  const city = escapeHtml(item.city || "Georgia");
  const category = escapeHtml(item.category || "Classifieds");
  const description = escapeHtml(item.description || "Contact the seller for more information.");
  const price = item.category === "Jobs"
    ? (Number(item.price || 0) > 0 ? Number(item.price).toLocaleString("en-US") + " GEL" : "Salary negotiable")
    : (Number(item.price || 0) > 0 ? Number(item.price).toLocaleString("en-US") + " GEL" : "Price on request");
  const imageMarkup = image ? '<img src="' + escapeHtml(image) + '" alt="' + title + '" width="720" loading="eager" style="max-width:100%;height:auto;border-radius:16px" />' : "";
  return '<article><p><a href="/">GoMarket</a> / <a href="/category/' + slugify(item.category) + '">' + category + '</a></p>' +
    (imageMarkup ? '<figure>' + imageMarkup + "</figure>" : "") +
    "<h1>" + title + "</h1><p><strong>" + escapeHtml(price) + "</strong></p>" +
    "<p>📍 " + city + ", Georgia · " + category + " · " + escapeHtml(item.condition || "Used") + "</p>" +
    "<p>" + description + "</p><p><a href="/">Browse more listings on GoMarket</a></p></article>";
}

function renderCategory(category, listings) {
  const title = "Buy and Sell " + category + " in Georgia";
  const intro = "Browse " + category.toLowerCase() + " for sale across Georgia. Discover local listings from sellers in Batumi, Tbilisi, Kutaisi and other cities on GoMarket.";
  const cards = listings.map(function (item) {
    const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
    const price = item.category === "Jobs"
      ? (Number(item.price || 0) > 0 ? Number(item.price).toLocaleString("en-US") + " GEL" : "Salary negotiable")
      : (Number(item.price || 0) > 0 ? Number(item.price).toLocaleString("en-US") + " GEL" : "Price on request");
    return '<article style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid #ddd">' +
      (image ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(item.title) + '" width="120" height="100" loading="lazy" style="object-fit:cover;border-radius:10px" />' : "") +
      '<div><h2><a href="' + escapeHtml(listingUrl(item)) + '">' + escapeHtml(item.title) + "</a></h2>" +
      "<p><strong>" + escapeHtml(price) + "</strong> · " + escapeHtml(item.city || "Georgia") + "</p>" +
      "<p>" + escapeHtml(String(item.description || "").slice(0, 180)) + "</p></div></article>";
  }).join("");
  return { title: title + " | GoMarket", description: intro, body: '<main><p><a href="/">GoMarket — Marketplace in Georgia</a></p><h1>' + escapeHtml(title) + "</h1><p>" + escapeHtml(intro) + "</p>" + (cards || "<p>No active listings in this category yet. Check back soon or browse all GoMarket listings.</p>") + "</main>" };
}

function shellFallback(title, message, status) {
  return {
    status: status || 200,
    html: '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title) + '</title><meta name="robots" content="noindex,nofollow"></head><body><main><h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(message) + '</p><p><a href="/">GoMarket home</a></p></main></body></html>'
  };
}

export default async function handler(req, res) {
  const requestUrl = new URL(req.url, SITE_URL);
  const type = requestUrl.searchParams.get("type");
  const origin = (req.headers["x-forwarded-proto"] || "https") + "://" + (req.headers.host || requestUrl.host);
  let template;
  try {
    const shellResponse = await fetch(origin + "/");
    if (!shellResponse.ok) throw new Error("Could not load the GoMarket app shell");
    template = await shellResponse.text();
  } catch (error) {
    const fallback = shellFallback("GoMarket", "The marketplace is temporarily unavailable. Please visit the homepage.", 503);
    res.status(fallback.status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(fallback.html);
    return;
  }

  try {
    if (type === "ad") {
      const id = requestUrl.searchParams.get("id") || "";
      if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) {
        const missing = shellFallback("Listing not found | GoMarket", "This listing could not be found.", 404);
        res.status(missing.status).setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(missing.html);
        return;
      }
      const params = new URLSearchParams({ select: "*", id: "eq." + id, status: "eq.active", limit: "1" });
      const rows = await queryListings(params);
      const item = rows && rows[0];
      if (!item) {
        const missing = shellFallback("Listing not found | GoMarket", "This listing is no longer available.", 404);
        res.status(missing.status).setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(missing.html);
        return;
      }
      const title = (item.title || "Listing") + " in " + (item.city || "Georgia") + " | GoMarket";
      const description = String(item.description || ("Find " + item.title + " in " + (item.city || "Georgia") + " on GoMarket.")).replace(/\s+/g, " ").slice(0, 155);
      const url = listingUrl(item);
      const image = safeImage(Array.isArray(item.photo_urls) ? item.photo_urls[0] : "");
      const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": title,
        "description": description,
        "url": url,
        "inLanguage": ["en", "ka", "ru"],
        "breadcrumb": {
          "@type": "BreadcrumbList",
          "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "GoMarket", "item": SITE_URL + "/" },
            { "@type": "ListItem", "position": 2, "name": item.category || "Classifieds", "item": SITE_URL + "/category/" + slugify(item.category) },
            { "@type": "ListItem", "position": 3, "name": item.title, "item": url }
          ]
        }
      };
      const html = buildPage(template, { title: title, description: description, url: url, image: image, type: "product", schema: schema, body: renderListing(item) });
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      res.status(200).end(html);
      return;
    }

    if (type === "category") {
      const slug = requestUrl.searchParams.get("slug") || "";
      const category = CATEGORY_BY_SLUG[slug];
      if (!category) {
        const missing = shellFallback("Category not found | GoMarket", "This category could not be found.", 404);
        res.status(missing.status).setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(missing.html);
        return;
      }
      const params = new URLSearchParams({ select: "*", category: "eq." + category, status: "eq.active", order: "created_at.desc", limit: "30" });
      const listings = await queryListings(params);
      const page = renderCategory(category, listings || []);
      const url = SITE_URL + "/category/" + slug;
      const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": page.title,
        "description": page.description,
        "url": url,
        "mainEntity": { "@type": "ItemList", "numberOfItems": listings.length, "itemListElement": listings.map(function (item, index) {
          return { "@type": "ListItem", "position": index + 1, "url": listingUrl(item), "name": item.title };
        }) }
      };
      const html = buildPage(template, { title: page.title, description: page.description, url: url, image: SITE_URL + "/gomarket-logo.svg", schema: schema, body: page.body });
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      res.status(200).end(html);
      return;
    }

    const missing = shellFallback("GoMarket", "Browse local listings across Georgia.", 404);
    res.status(missing.status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(missing.html);
  } catch (error) {
    console.error("GoMarket SEO page error:", error);
    const fallback = shellFallback("GoMarket temporarily unavailable", "Please try again shortly.", 503);
    res.status(fallback.status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(fallback.status).end(fallback.html);
  }
}
