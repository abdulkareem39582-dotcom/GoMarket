import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_BUCKETS = new Set(["chat-photos", "chat-audio"]);

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const configuredOrigins = Deno.env.get("APP_ORIGINS") || "";
  const primaryOrigin = (Deno.env.get("APP_ORIGIN") || "https://go-market-one.vercel.app").trim();
  const origins = [
    primaryOrigin,
    "https://go-market-one.vercel.app",
    "https://go-market-91a0xdhgl-go-market2.vercel.app",
    ...configuredOrigins.split(",").map((value) => value.trim()).filter(Boolean),
    "capacitor://localhost",
    "http://localhost",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://127.0.0.1",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:4173",
  ];
  return [...new Set(origins)].includes(origin) ? origin : null;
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
    if (!/^Bearer\s+\S+$/i.test(authorization)) {
      return respond(401, { error: "Please sign in to clean up this attachment." }, origin);
    }

    const token = authorization.replace(/^Bearer\\s+/i, "");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !publicKey) {
      console.error("Chat attachment cleanup is missing public Supabase configuration.");
      return respond(503, { error: "Attachment cleanup is temporarily unavailable." }, origin);
    }

    // This client is always scoped to the exact JWT supplied by the uploader.
    // No service-role key or RLS bypass is used for Storage deletion.
    const userClient = createClient(supabaseUrl, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) {
      return respond(401, { error: "The uploading session is no longer valid." }, origin);
    }

    const body = await req.json().catch(() => null);
    const bucket = body?.bucket;
    const path = body?.path;
    if (typeof bucket !== "string" || !ALLOWED_BUCKETS.has(bucket)) {
      return respond(400, { error: "This attachment bucket is not allowed." }, origin);
    }
    if (typeof path !== "string" || path.length > 512) {
      return respond(400, { error: "A valid attachment path is required." }, origin);
    }

    const segments = path.split("/");
    if (
      segments.length !== 3
      || segments[0] !== authData.user.id
      || !UUID_RE.test(segments[1])
      || !segments[2]
      || segments[2] === "."
      || segments[2] === ".."
      || segments[2].includes("\\")
      || /[?#]/.test(segments[2])
    ) {
      return respond(400, { error: "The attachment path is invalid or does not belong to your account." }, origin);
    }

    // The caller's original JWT makes Storage DELETE RLS authoritative:
    // the object must still be in this user's folder and satisfy bucket policy.
    const { data: deletedObjects, error: removeError } = await userClient.storage
      .from(bucket)
      .remove([path]);
    if (removeError) {
      console.warn("Chat attachment cleanup was denied or failed:", removeError.message);
      return respond(403, { error: "The attachment could not be removed under your account's Storage permissions." }, origin);
    }

    const deleted = (deletedObjects || []).some((object) => object?.name === path);
    return respond(deleted ? 200 : 404, {
      deleted,
      ...(deleted ? {} : { error: "The attachment was not found or was not deleted." }),
    }, origin);
  } catch (error) {
    console.error("Chat attachment cleanup failed:", error instanceof Error ? error.message : "Unknown error");
    return respond(500, { error: "Attachment cleanup failed safely." }, origin);
  }
});
