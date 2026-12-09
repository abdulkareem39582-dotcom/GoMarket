import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_DURATIONS = new Set([24, 168, 720]);
const PERMANENT_BAN_DURATION = "876000h";

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function previousBanDuration(bannedUntil: string | null | undefined): string {
  if (!bannedUntil) return "none";
  const expiry = Date.parse(bannedUntil);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return "none";
  return `${Math.max(1, Math.ceil((expiry - Date.now()) / 1000))}s`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." });

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) {
    return respond(401, { error: "A valid sign-in is required." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Missing Supabase server environment configuration.");
    return respond(500, { error: "Moderation service is not configured." });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    // Verify the caller's JWT with Supabase Auth; never trust a client-supplied admin ID.
    const { data: callerData, error: callerError } = await adminClient.auth.getUser(token);
    if (callerError || !callerData.user) {
      return respond(401, { error: "Your session is invalid. Please sign in again." });
    }
    const adminId = callerData.user.id;

    const { data: adminGrant, error: grantError } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", adminId)
      .maybeSingle();
    if (grantError || !adminGrant) {
      return respond(403, { error: "Administrator access is required." });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return respond(400, { error: "A valid JSON request body is required." });
    }

    const action = body.action;
    if (action === "list") {
      const { data, error } = await adminClient
        .from("user_moderation")
        .select("user_id,status,suspended_until,reason,updated_by,updated_at,current_event_id")
        .order("updated_at", { ascending: false });
      if (error) {
        console.error("Moderation list query failed:", error.code || "unknown");
        return respond(500, { error: "Could not load account moderation records." });
      }
      return respond(200, { ok: true, moderation: data || [] });
    }

    if (!["suspend", "ban", "restore"].includes(action)) {
      return respond(400, { error: "Unsupported moderation action." });
    }

    const targetUserId = typeof body.target_user_id === "string" ? body.target_user_id : "";
    const operationId = typeof body.operation_id === "string" ? body.operation_id : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

    if (!UUID_RE.test(targetUserId)) {
      return respond(400, { error: "A valid target user is required." });
    }
    if (!UUID_RE.test(operationId)) {
      return respond(400, { error: "A valid operation ID is required. Please retry the action." });
    }
    if (targetUserId === adminId) {
      return respond(403, { error: "You cannot moderate your own administrator account." });
    }
    if (action !== "restore" && reason.length < 3) {
      return respond(400, { error: "Please provide a moderation reason of at least 3 characters." });
    }

    let durationHours: number | null = null;
    if (action === "suspend") {
      durationHours = Number(body.duration_hours);
      if (!ALLOWED_DURATIONS.has(durationHours)) {
        return respond(400, { error: "Choose a suspension of 24 hours, 7 days, or 30 days." });
      }
    }

    const { data: targetAdmin, error: targetAdminError } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", targetUserId)
      .maybeSingle();
    if (targetAdminError) {
      return respond(500, { error: "Could not verify the target account's role." });
    }
    if (targetAdmin) {
      return respond(403, { error: "Administrator accounts cannot be moderated from this screen." });
    }

    // A retry after a committed moderation event must not touch Auth again.
    // In particular, repeating a temporary suspension must not extend the Auth
    // ban beyond the original database suspended_until timestamp.
    const { data: priorOperation, error: priorOperationError } = await adminClient
      .from("user_moderation_events")
      .select("id,target_user_id,action,details")
      .eq("operation_id", operationId)
      .neq("action", "operation_failed")
      .maybeSingle();

    if (priorOperationError) {
      console.error("Could not check moderation operation idempotency:", priorOperationError.code || "unknown");
      return respond(500, { error: "Could not verify whether this moderation action was already completed." });
    }

    if (priorOperation) {
      if (priorOperation.target_user_id !== targetUserId || priorOperation.action !== action) {
        return respond(409, { error: "This operation ID was already used for a different moderation action." });
      }
      return respond(200, {
        ...(priorOperation.details || {}),
        ok: true,
        event_id: priorOperation.id,
        idempotent: true,
      });
    }

    const { data: targetResult, error: targetError } =
      await adminClient.auth.admin.getUserById(targetUserId);
    if (targetError || !targetResult.user) {
      return respond(404, { error: "The target account could not be found." });
    }

    const priorBanUntil = targetResult.user.banned_until || null;
    const authBanDuration = action === "restore"
      ? "none"
      : action === "ban"
        ? PERMANENT_BAN_DURATION
        : `${durationHours}h`;

    // Supabase Auth is external to Postgres. Apply it first, then commit the
    // database transition. If the database step fails, restore the previous
    // Auth ban state and record a failure event for manual reconciliation.
    const { error: authError } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      { ban_duration: authBanDuration },
    );

    if (authError) {
      const { error: failureLogError } = await adminClient.rpc(
        "record_user_moderation_failure",
        {
          p_admin_id: adminId,
          p_target_user_id: targetUserId,
          p_action: action,
          p_reason: reason || null,
          p_operation_id: operationId,
          p_error_code: authError.code || "auth_update_failed",
        },
      );
      if (failureLogError) {
        console.error("Could not record Auth moderation failure:", failureLogError.code || "unknown");
      }
      return respond(502, {
        error: "Supabase Auth could not apply the account restriction. No database moderation change was committed.",
        operation_id: operationId,
      });
    }

    const { data: moderationResult, error: moderationError } = await adminClient.rpc(
      "apply_user_moderation",
      {
        p_admin_id: adminId,
        p_target_user_id: targetUserId,
        p_action: action,
        p_reason: reason || null,
        p_duration_hours: durationHours,
        p_operation_id: operationId,
      },
    );

    if (moderationError || !moderationResult?.ok) {
      const rollbackDuration = previousBanDuration(priorBanUntil);
      const { error: rollbackError } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { ban_duration: rollbackDuration },
      );

      const { error: failureLogError } = await adminClient.rpc(
        "record_user_moderation_failure",
        {
          p_admin_id: adminId,
          p_target_user_id: targetUserId,
          p_action: action,
          p_reason: reason || null,
          p_operation_id: operationId,
          p_error_code: moderationError?.code || "database_transition_failed",
        },
      );

      if (rollbackError) {
        console.error("Auth compensation failed; manual reconciliation is required:", rollbackError.code || "unknown");
      }
      if (failureLogError) {
        console.error("Could not record moderation failure:", failureLogError.code || "unknown");
      }

      return respond(502, {
        error: rollbackError
          ? "Moderation could not be completed and the Auth rollback also failed. Manual reconciliation is required."
          : "The database moderation step failed. The previous Auth restriction was restored; no successful moderation event was committed.",
        operation_id: operationId,
        manual_reconciliation_required: Boolean(rollbackError || failureLogError),
      });
    }

    return respond(200, moderationResult);
  } catch (error) {
    console.error("Unexpected moderation service error:", error);
    return respond(500, { error: "An unexpected moderation error occurred." });
  }
});
