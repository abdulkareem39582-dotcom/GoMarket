const DEFAULT_SITE_URL = "https://go-market-one.vercel.app";
const CATEGORY_SLUGS = ["vehicles", "real-estate", "electronics", "home-garden", "fashion", "sports", "jobs", "services"];
const PAGE_SIZE = 1000;
const MAX_URLS = 50000;

function safeDeploymentOrigin(value) {
  if (typeof value !== "string" || !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(value)) return "";
  return "https://" + value;
}

function siteUrl() {
  return safeDeploymentOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) || DEFAULT_SITE_URL;
}

function escapeXml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function slugify(value) {
  return String(value || "listing").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "listing";
}

function getConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
    key: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
  };
}

async function loadPage(config, offset, now) {
  const endpoint = new URL("/rest/v1/listings", config.url);
  endpoint.search = new URLSearchParams({
    select: "id,title,updated_at,created_at",
    status: "eq.active",
    or: "(expires_at.is.null,expires_at.gt." + now + ")",
    order: "created_at.desc,id.desc",
    limit: String(PAGE_SIZE),
    offset: String(offset)
  }).toString();
  const response = await fetch(endpoint, {
    headers: { apikey: config.key, Authorization: "Bearer " + config.key, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Sitemap listing query failed (" + response.status + ")");
  return response.json();
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).end("Method Not Allowed");
  }
  const config = getConfig();
  if (!config.url || !config.key) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).end("Sitemap temporarily unavailable");
  }

  try {
    const now = new Date().toISOString();
    const urls = [
      { loc: siteUrl() + "/", priority: "1.0", changefreq: "daily" },
      ...CATEGORY_SLUGS.map(slug => ({ loc: siteUrl() + "/category/" + slug, priority: "0.7", changefreq: "daily" }))
    ];
    for (let offset = 0; offset < MAX_URLS - urls.length; offset += PAGE_SIZE) {
      const rows = await loadPage(config, offset, now);
      for (const item of rows || []) {
        if (!item.id || !item.title) continue;
        urls.push({
          loc: siteUrl() + "/ad/" + encodeURIComponent(String(item.id)) + "/" + slugify(item.title),
          lastmod: item.updated_at || item.created_at,
          priority: "0.6",
          changefreq: "weekly"
        });
        if (urls.length >= MAX_URLS) break;
      }
      if (!rows || rows.length < PAGE_SIZE || urls.length >= MAX_URLS) break;
    }

    const body = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map(entry => "  <url><loc>" + escapeXml(entry.loc) + "</loc>" +
        (entry.lastmod ? "<lastmod>" + escapeXml(new Date(entry.lastmod).toISOString()) + "</lastmod>" : "") +
        "<changefreq>" + entry.changefreq + "</changefreq><priority>" + entry.priority + "</priority></url>"
      ).join("\n") + "\n</urlset>";

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    return req.method === "HEAD" ? res.status(200).end() : res.status(200).end(body);
  } catch (error) {
    console.error("GoMarket sitemap generation failed:", error?.message || "unknown");
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).end("Sitemap temporarily unavailable");
  }
}
