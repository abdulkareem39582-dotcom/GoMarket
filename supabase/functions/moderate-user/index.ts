import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const configuredOrigins = Deno.env.get("APP_ORIGINS") || "";
  const primaryOrigin = (Deno.env.get("APP_ORIGIN") || "https://go-market-one.vercel.app").trim();
  const appOrigins = [
    primaryOrigin,
    // Keep the known production alias allowed when APP_ORIGIN is customized.
    "https://go-market-one.vercel.app",
    // Keep the known GoMarket Vercel alias available to the moderation UI,
    // matching the listing-photo cleanup function.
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_DURATIONS = new Set([24, 168, 720]);
const PERMANENT_BAN_DURATION = "876000h";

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

function previousBanDuration(bannedUntil: string | null | undefined): string {
  if (!bannedUntil) return "none";
  const expiry = Date.parse(bannedUntil);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return "none";
  return `${Math.max(1, Math.ceil((expiry - Date.now()) / 1000))}s`;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const reply = (status: number, body: Record<string, unknown>) => respond(status, body, origin);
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
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." });

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) {
    return reply(401, { error: "A valid sign-in is required." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Missing Supabase server environment configuration.");
    return reply(500, { error: "Moderation service is not configured." });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let lockHeld = false;

  const releaseOperationLock = async (adminId: string, targetUserId: string, operationId: string) => {
    const { data, error } = await adminClient.rpc("release_user_moderation_lock", {
      p_admin_id: adminId,
      p_target_user_id: targetUserId,
      p_operation_id: operationId,
    });
    if (error || data !== true) {
      console.error("Could not release moderation operation lock:", error?.code || "lock_not_released");
      return false;
    }
    lockHeld = false;
    return true;
  };

  const retainForReconciliation = async (
    adminId: string, targetUserId: string, operationId: string, errorCode: string,
  ) => {
    const { data: marked, error } = await adminClient.rpc("mark_user_moderation_reconciliation", {
      p_admin_id: adminId,
      p_target_user_id: targetUserId,
      p_operation_id: operationId,
      p_error: errorCode,
    });
    if (error || marked !== true) {
      console.error("Could not mark moderation lock for reconciliation:", error?.code || "lock_not_marked");
      // Keep lockHeld true so the outer catch can make one more best-effort attempt.
      throw new Error("Could not persist moderation reconciliation state.");
    }
    lockHeld = false;
    return true;
  };

  const tryRetainForReconciliation = async (
    adminId: string, targetUserId: string, operationId: string, errorCode: string,
  ) => {
    try {
      return await retainForReconciliation(adminId, targetUserId, operationId, errorCode);
    } catch (error) {
      console.error("Moderation reconciliation state remains uncertain:", error);
      return false;
    }
  };

  let activeAdminId: string | null = null;
  let activeTargetUserId: string | null = null;
  let activeOperationId: string | null = null;

  try {
    // Verify the caller's JWT with Supabase Auth; never trust a client-supplied admin ID.
    const { data: callerData, error: callerError } = await adminClient.auth.getUser(token);
    if (callerError || !callerData.user) {
      return reply(401, { error: "Your session is invalid. Please sign in again." });
    }
    const adminId = callerData.user.id;
    activeAdminId = adminId;

    const { data: adminGrant, error: grantError } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", adminId)
      .maybeSingle();
    if (grantError || !adminGrant) {
      return reply(403, { error: "Administrator access is required." });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return reply(400, { error: "A valid JSON request body is required." });
    }

    const action = body.action;
    if (action === "list") {
      const { data, error } = await adminClient
        .from("user_moderation")
        .select("user_id,status,suspended_until,reason,updated_by,updated_at,current_event_id")
        .order("updated_at", { ascending: false });
      if (error) {
        console.error("Moderation list query failed:", error.code || "unknown");
        return reply(500, { error: "Could not load account moderation records." });
      }
      const { data: operationLocks, error: lockListError } = await adminClient.rpc(
        "list_user_moderation_operation_locks",
        { p_admin_id: adminId },
      );
      if (lockListError) {
        console.error("Could not load moderation operation locks:", lockListError.code || "unknown");
        return reply(500, { error: "Could not load moderation recovery records." });
      }
      return reply(200, {
        ok: true,
        moderation: data || [],
        operation_locks: operationLocks || [],
      });
    }

    if (!["suspend", "ban", "restore", "reconcile"].includes(action)) {
      return reply(400, { error: "Unsupported moderation action." });
    }

    const targetUserId = typeof body.target_user_id === "string" ? body.target_user_id : "";
    const operationId = typeof body.operation_id === "string" ? body.operation_id : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

    if (!UUID_RE.test(targetUserId)) {
      return reply(400, { error: "A valid target user is required." });
    }
    if (!UUID_RE.test(operationId)) {
      return reply(400, { error: "A valid operation ID is required. Please retry the action." });
    }
    if (targetUserId === adminId) {
      return reply(403, { error: "You cannot moderate your own administrator account." });
    }
    if (action !== "restore" && action !== "reconcile" && reason.length < 3) {
      return reply(400, { error: "Please provide a moderation reason of at least 3 characters." });
    }

    let durationHours: number | null = null;
    if (action === "suspend") {
      durationHours = Number(body.duration_hours);
      if (!ALLOWED_DURATIONS.has(durationHours)) {
        return reply(400, { error: "Choose a suspension of 24 hours, 7 days, or 30 days." });
      }
    }

    const { data: targetAdmin, error: targetAdminError } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", targetUserId)
      .maybeSingle();
    if (targetAdminError) {
      return reply(500, { error: "Could not verify the target account's role." });
    }
    if (targetAdmin) {
      return reply(403, { error: "Administrator accounts cannot be moderated from this screen." });
    }

    if (action === "reconcile") {
      if (body.confirm_no_active_request !== true) {
        return reply(400, {
          error: "Confirm that the original moderation request has stopped before starting recovery.",
        });
      }

      const { data: recoveryLock, error: beginError } = await adminClient.rpc(
        "begin_user_moderation_reconciliation",
        {
          p_admin_id: adminId,
          p_target_user_id: targetUserId,
          p_operation_id: operationId,
          p_confirm_no_active_request: true,
        },
      );
      if (beginError || !recoveryLock) {
        console.error("Could not begin moderation lock recovery:", beginError?.code || "lock_not_available");
        return reply(409, { error: "This moderation lock could not be claimed for recovery. Refresh and try again." });
      }

      // Track the claimed recovery lock so the outer catch can move it back
      // to needs_reconciliation if any unexpected exception interrupts recovery.
      lockHeld = true;
      activeTargetUserId = targetUserId;
      activeOperationId = operationId;

      const { data: moderationState, error: stateError } = await adminClient
        .from("user_moderation")
        .select("status,suspended_until,current_event_id")
        .eq("user_id", targetUserId)
        .maybeSingle();
      if (stateError) {
        await retainForReconciliation(adminId, targetUserId, operationId, "recovery_database_state_read_failed");
        return reply(500, { error: "Could not read the database moderation state. The lock remains held." });
      }

      const now = Date.now();
      const suspensionExpiry = moderationState?.status === "suspended" && moderationState.suspended_until
        ? Date.parse(moderationState.suspended_until)
        : 0;
      const desiredAuthDuration = moderationState?.status === "permanently_banned"
        ? PERMANENT_BAN_DURATION
        : moderationState?.status === "suspended" && suspensionExpiry > now
          ? `${Math.max(1, Math.ceil((suspensionExpiry - now) / 1000))}s`
          : "none";

      const { error: authRecoveryError } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { ban_duration: desiredAuthDuration },
      );
      if (authRecoveryError) {
        await retainForReconciliation(adminId, targetUserId, operationId, "recovery_auth_update_failed");
        return reply(502, { error: "Supabase Auth could not be reconciled. The lock remains held for another review." });
      }

      const { data: verifiedAuth, error: verifyError } =
        await adminClient.auth.admin.getUserById(targetUserId);
      const actualExpiry = verifiedAuth?.user?.banned_until ? Date.parse(verifiedAuth.user.banned_until) : 0;
      const isPermanentBan = desiredAuthDuration === PERMANENT_BAN_DURATION;
      const authMatchesDatabase = !verifyError && !!verifiedAuth?.user && (
        desiredAuthDuration === "none"
          ? actualExpiry === 0 || actualExpiry <= Date.now()
          : isPermanentBan
            ? actualExpiry > Date.now() + 90 * 365 * 24 * 60 * 60 * 1000
            : actualExpiry > Date.now() && Math.abs(actualExpiry - suspensionExpiry) <= 120000
      );
      if (!authMatchesDatabase) {
        await retainForReconciliation(adminId, targetUserId, operationId, "recovery_auth_state_verification_failed");
        return reply(502, { error: "Auth was updated but its resulting state did not match the database. The lock remains held." });
      }

      const { error: auditError } = await adminClient.rpc(
        "service_record_moderation_reconciliation_audit",
        {
          p_admin_id: adminId,
          p_target_user_id: targetUserId,
          p_operation_id: operationId,
          p_database_status: moderationState?.status || "active",
        },
      );
      if (auditError) {
        await retainForReconciliation(adminId, targetUserId, operationId, "recovery_audit_log_failed");
        return reply(500, { error: "Auth matches the database, but the audit log failed. The lock remains held." });
      }

      const { data: released, error: finishError } = await adminClient.rpc(
        "finish_user_moderation_reconciliation",
        {
          p_admin_id: adminId,
          p_target_user_id: targetUserId,
          p_operation_id: operationId,
        },
      );
      if (finishError || released !== true) {
        await retainForReconciliation(adminId, targetUserId, operationId, "recovery_lock_release_failed");
        return reply(500, { error: "Auth was reconciled, but the lock could not be cleared. Refresh and review again." });
      }

      lockHeld = false;
      return reply(200, {
        ok: true,
        message: "The moderation lock was reconciled and cleared. Auth now matches the database moderation state.",
        database_status: moderationState?.status || "active",
      });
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
      return reply(500, { error: "Could not verify whether this moderation action was already completed." });
    }

    if (priorOperation) {
      if (priorOperation.target_user_id !== targetUserId || priorOperation.action !== action) {
        return reply(409, { error: "This operation ID was already used for a different moderation action." });
      }

      // A committed event does not prove that its durable operation lock was
      // released. Do not report full completion while the exact lock remains.
      const { data: operationLocks, error: operationLocksError } = await adminClient.rpc(
        "list_user_moderation_operation_locks",
        { p_admin_id: adminId },
      );
      if (operationLocksError || !Array.isArray(operationLocks)) {
        console.error("Could not verify the committed moderation operation lock:", operationLocksError?.code || "invalid_lock_list");
        return reply(500, {
          error: "The moderation event was committed, but its operation-lock state could not be verified. Do not retry with a new operation ID.",
          committed: true,
          idempotent: true,
          event_id: priorOperation.id,
          operation_id: operationId,
          operation_lock_state: "unknown",
        });
      }

      const matchingLock = operationLocks.find((lock: Record<string, unknown>) =>
        lock.target_user_id === targetUserId && lock.operation_id === operationId
      );
      if (matchingLock) {
        return reply(409, {
          error: "This moderation action is already committed, but its operation lock remains. Do not retry with a new operation ID; refresh the moderation queue and resolve the existing operation.",
          committed: true,
          idempotent: true,
          event_id: priorOperation.id,
          operation_id: operationId,
          operation_lock_state: matchingLock.state,
        });
      }

      return reply(200, {
        ...(priorOperation.details || {}),
        ok: true,
        event_id: priorOperation.id,
        idempotent: true,
      });
    }

    // Acquire a durable per-target lock before touching Supabase Auth. Unlike a
    // Postgres advisory transaction lock, this row spans the Auth HTTP request.
    const { data: lockResult, error: lockError } = await adminClient.rpc(
      "acquire_user_moderation_lock",
      {
        p_admin_id: adminId,
        p_target_user_id: targetUserId,
        p_action: action,
        p_operation_id: operationId,
      },
    );
    if (lockError) {
      console.error("Could not acquire moderation operation lock:", lockError.code || "unknown");
      return reply(500, { error: "Could not safely start this moderation action. Please retry." });
    }
    if (!lockResult?.acquired) {
      return reply(409, {
        error: lockResult?.state === "needs_reconciliation"
          ? "A previous moderation operation for this account needs manual reconciliation before another action can run."
          : "Another moderation operation is already running for this account. Please wait and retry.",
        operation_id: lockResult?.operation_id || null,
      });
    }
    lockHeld = true;
    activeTargetUserId = targetUserId;
    activeOperationId = operationId;

    const { data: targetResult, error: targetError } =
      await adminClient.auth.admin.getUserById(targetUserId);
    if (targetError || !targetResult.user) {
      const released = await releaseOperationLock(adminId, targetUserId, operationId);
      if (!released) await retainForReconciliation(adminId, targetUserId, operationId, "target_lookup_failed_lock_release_failed");
      return reply(404, { error: "The target account could not be found." });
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
      // An Auth transport error can be ambiguous: retain the lock until an
      // operator verifies the actual Auth ban state against the database.
      await retainForReconciliation(
        adminId, targetUserId, operationId,
        failureLogError ? "auth_update_and_failure_log_uncertain" : "auth_update_uncertain",
      );
      return reply(502, {
        error: "Supabase Auth could not confirm the account restriction. This account is locked for manual reconciliation before another moderation action.",
        operation_id: operationId,
        manual_reconciliation_required: true,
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
      // A transport failure without a Postgres error code may mean the RPC
      // committed but its response was lost. Do not compensate Auth blindly.
      if (moderationError && !moderationError.code) {
        await retainForReconciliation(
          adminId, targetUserId, operationId, "database_rpc_outcome_uncertain",
        );
        return reply(502, {
          error: "The database response was interrupted, so the final moderation state is uncertain. This account is locked for manual reconciliation.",
          operation_id: operationId,
          manual_reconciliation_required: true,
        });
      }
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

      if (rollbackError || failureLogError) {
        await retainForReconciliation(
          adminId, targetUserId, operationId,
          rollbackError ? "auth_compensation_failed" : "failure_event_recording_failed",
        );
      } else {
        const released = await releaseOperationLock(adminId, targetUserId, operationId);
        if (!released) {
          await retainForReconciliation(adminId, targetUserId, operationId, "lock_release_failed_after_compensation");
        }
      }

      return reply(502, {
        error: rollbackError || failureLogError
          ? "Moderation failed and could not be fully reconciled. This account remains locked until manual reconciliation."
          : "The database moderation step failed. The previous Auth restriction was restored; no successful moderation event was committed.",
        operation_id: operationId,
        manual_reconciliation_required: Boolean(rollbackError || failureLogError),
      });
    }

    const released = await releaseOperationLock(adminId, targetUserId, operationId);
    if (!released) {
      await retainForReconciliation(adminId, targetUserId, operationId, "lock_release_failed_after_success");
      return reply(200, {
        ...moderationResult,
        manual_reconciliation_required: true,
        warning: "The moderation action completed, but its operation lock could not be cleared. Manual reconciliation is required before another action.",
      });
    }
    return reply(200, moderationResult);
  } catch (error) {
    console.error("Unexpected moderation service error:", error);
    if (lockHeld && activeAdminId && activeTargetUserId && activeOperationId) {
      await tryRetainForReconciliation(
        activeAdminId, activeTargetUserId, activeOperationId, "unexpected_edge_function_error",
      );
    }
    return reply(500, { error: "An unexpected moderation error occurred. If this involved a seller account, its moderation lock may require manual reconciliation." });
  }
});
