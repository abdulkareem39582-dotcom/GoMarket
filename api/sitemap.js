const SITE_URL = "https://go-market-one.vercel.app";
const PAGE_SIZE = 1000;

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).end("Method Not Allowed");
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return res.status(503).setHeader("Cache-Control", "no-store").end("Sitemap temporarily unavailable");
  }

  try {
    const now = new Date().toISOString();
    const rows = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const endpoint = new URL("/rest/v1/listings", supabaseUrl);
      endpoint.searchParams.set("select", "id,updated_at,created_at");
      endpoint.searchParams.set("status", "eq.active");
      endpoint.searchParams.set("expires_at", `gt.${now}`);
      endpoint.searchParams.set("order", "updated_at.desc");
      const response = await fetch(endpoint, {
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${publishableKey}`,
          Range: `${offset}-${offset + PAGE_SIZE - 1}`,
          "Range-Unit": "items"
        }
      });
      if (!response.ok) throw new Error(`Supabase returned ${response.status}`);
      const page = await response.json();
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    const entries = [
      `  <url>\n    <loc>${SITE_URL}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
      ...rows.map((listing) => {
        const lastmod = listing.updated_at || listing.created_at;
        return `  <url>\n    <loc>${SITE_URL}/?listing=${encodeURIComponent(listing.id)}</loc>${lastmod ? `\n    <lastmod>${xmlEscape(new Date(lastmod).toISOString())}</lastmod>` : ""}\n  </url>`;
      })
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>`;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).send(xml);
  } catch (error) {
    console.error("GoMarket sitemap generation failed:", error.message);
    return res.status(502).setHeader("Cache-Control", "no-store").end("Sitemap temporarily unavailable");
  }
}
