import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;

  // Configure additional production/preview origins as a comma-separated
  // APP_ORIGINS value. Keep APP_ORIGIN compatible with existing deployments.
  const configuredOrigins = Deno.env.get("APP_ORIGINS") || "";
  const primaryOrigin = (Deno.env.get("APP_ORIGIN") || "https://go-market-one.vercel.app").trim();
  const appOrigins = [
    primaryOrigin,
    // Keep the known GoMarket Vercel production aliases working even when
    // APP_ORIGIN is still set to the older project alias.
    "https://go-market-one.vercel.app",
    "https://go-market-91a0xdhgl-go-market2.vercel.app",
    ...configuredOrigins.split(",").map((value) => value.trim()).filter(Boolean),
  ].filter(Boolean);
  const localOrigins = [
    "capacitor://localhost",
    "http://localhost",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://127.0.0.1",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:4173",
  ];

  return [...new Set([...appOrigins, ...localOrigins])].includes(origin) ? origin : null;
}

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  const allowed = allowedOrigin(origin);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Vary": "Origin",
      ...(allowed ? { "Access-Control-Allow-Origin": allowed } : {}),
    },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    const allowed = allowedOrigin(origin);
    return new Response("ok", {
      headers: {
        ...corsHeaders,
        "Vary": "Origin",
        ...(allowed ? { "Access-Control-Allow-Origin": allowed } : {}),
      },
    });
  }
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." }, origin);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) {
      return respond(401, { error: "Please sign in to clean up listing photos." }, origin);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !serviceRoleKey || !publicKey) {
      console.error("Listing-photo cleanup is missing required Supabase configuration.");
      return respond(503, { error: "Photo cleanup is temporarily unavailable." }, origin);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) {
      return respond(401, { error: "Your session is invalid. Please sign in again." }, origin);
    }

    const body = await req.json().catch(() => null);
    const listingId = body?.listing_id == null ? null : body.listing_id;
    const suppliedPaths = body?.paths;
    if (listingId !== null && (typeof listingId !== "string" || !UUID_RE.test(listingId))) {
      return respond(400, { error: "A valid listing is required." }, origin);
    }
    if (!Array.isArray(suppliedPaths) || suppliedPaths.length < 1 || suppliedPaths.length > 100) {
      return respond(400, { error: "Provide between 1 and 100 photo paths." }, origin);
    }

    // Keep multi-object delete requests in the same stable path order used by listing-reference locks.
    const paths = [...new Set(suppliedPaths)].sort();
    if (paths.length !== suppliedPaths.length || paths.some((path) =>
      typeof path !== "string"
      || path.length > 512
      || !path.startsWith(authData.user.id + "/")
      || path.split("/").length !== 2
      || path.endsWith("/")
      || path.includes("\\")
      || path.split("/").some((segment) => segment === "." || segment === "..")
    )) {
      return respond(400, { error: "One or more photo paths are invalid or do not belong to your account." }, origin);
    }

    if (listingId) {
      const { data: listing, error: listingError } = await admin
        .from("listings")
        .select("id,user_id")
        .eq("id", listingId)
        .maybeSingle();
      if (listingError) {
        console.error("Listing ownership lookup failed:", listingError.message);
        return respond(500, { error: "Could not verify listing ownership." }, origin);
      }
      if (!listing || listing.user_id !== authData.user.id) {
        return respond(403, { error: "You can only clean up photos from your own listing." }, origin);
      }
    }

    // Use the caller's JWT for Storage so the Storage DELETE RLS policy runs.
    // The service-role client is used only for identity and listing ownership.
    const userClient = createClient(supabaseUrl, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authorization } },
    });
    // A single Storage DELETE request may lock multiple object rows in an
    // execution order chosen by PostgreSQL, which is not guaranteed to match
    // this client's sorted input. Issue one object per request instead: each
    // request takes at most one photo advisory lock, so it cannot form a
    // multi-lock cycle with a listing/avatar transaction that locks paths in
    // canonical order. Keep requests sequential; Promise.all would defeat this.
    const deletedPaths: string[] = [];
    let hadRemoveError = false;
    for (const path of paths) {
      const { data: deletedObjects, error: removeError } = await userClient.storage
        .from("listing-photos")
        .remove([path]);

      if (removeError) {
        hadRemoveError = true;
        console.warn("A listing photo was denied or could not be deleted:", removeError.message);
      }

      for (const object of deletedObjects || []) {
        if (object?.name === path && !deletedPaths.includes(path)) {
          deletedPaths.push(path);
        }
      }
    }

    // Storage returns the objects it actually deleted. RLS may leave some
    // requested objects untouched, so never report the whole request as deleted.
    const deletedSet = new Set(deletedPaths);
    const retainedPaths = paths.filter((path) => !deletedSet.has(path));

    return respond(200, {
      deleted_paths: deletedPaths,
      retained_paths: retainedPaths,
      ...(hadRemoveError ? { warning: "Some photos could not be deleted; retained paths are listed." } : {}),
    }, origin);
  } catch (error) {
    console.error("Listing-photo cleanup failed:", error instanceof Error ? error.message : "Unknown error");
    return respond(500, { error: "The cleanup result could not be confirmed. Refresh the listing before retrying." }, origin);
  }
});
