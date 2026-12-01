const SITE_URL = "https://go-market-one.vercel.app";
const CATEGORY_SLUGS = ["vehicles", "real-estate", "electronics", "home-garden", "fashion", "sports", "jobs", "services"];

function slugify(value) {
  return String(value || "listing").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "listing";
}

function xmlEscape(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function getConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
    key: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
  };
}

async function loadPage(config, offset) {
  const query = new URLSearchParams({
    select: "id,title,created_at",
    status: "eq.active",
    order: "created_at.desc",
    limit: "1000",
    offset: String(offset)
  });
  const response = await fetch(config.url.replace(/\/$/, "") + "/rest/v1/listings?" + query.toString(), {
    headers: { apikey: config.key, Authorization: "Bearer " + config.key, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Sitemap listing query failed (" + response.status + ")");
  return response.json();
}

export default async function handler(req, res) {
  const config = getConfig();
  if (!config.url || !config.key) {
    res.status(503).setHeader("Content-Type", "text/plain; charset=utf-8").end("Sitemap temporarily unavailable");
    return;
  }

  try {
    const urls = [{ loc: SITE_URL + "/", priority: "1.0", changefreq: "daily" }];
    CATEGORY_SLUGS.forEach(function (slug) {
      urls.push({ loc: SITE_URL + "/category/" + slug, priority: "0.7", changefreq: "daily" });
    });

    let offset = 0;
    while (offset < 10000) {
      const rows = await loadPage(config, offset);
      (rows || []).forEach(function (item) {
        if (!item.id || !item.title) return;
        const loc = SITE_URL + "/ad/" + encodeURIComponent(String(item.id)) + "/" + slugify(item.title);
        urls.push({ loc: loc, lastmod: item.created_at, priority: "0.6", changefreq: "weekly" });
      });
      if (!rows || rows.length < 1000) break;
      offset += 1000;
    }

    const body = '<?xml version="1.0" encoding="UTF-8"?>\\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n' +
      urls.map(function (entry) {
        return "  <url><loc>" + xmlEscape(entry.loc) + "</loc>" +
          (entry.lastmod ? "<lastmod>" + xmlEscape(entry.lastmod) + "</lastmod>" : "") +
          "<changefreq>" + entry.changefreq + "</changefreq><priority>" + entry.priority + "</priority></url>";
      }).join("\\n") + "\\n</urlset>";

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    res.status(200).end(body);
  } catch (error) {
    console.error("GoMarket sitemap generation failed:", error);
    res.status(503).setHeader("Content-Type", "text/plain; charset=utf-8").end("Sitemap temporarily unavailable");
  }
}
