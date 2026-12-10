import { createClient } from "npm:@supabase/supabase-js@2";
import { getVerifiedPaymentStatusTransition } from "../_shared/payment-status-utils.js";

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const appOrigin = Deno.env.get("APP_ORIGIN") || "https://go-market-one.vercel.app";
  return origin === appOrigin || origin === "capacitor://localhost" || origin === "http://localhost"
    ? origin : null;
}

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const allowed = allowedOrigin(origin);
  if (allowed) headers["Access-Control-Allow-Origin"] = allowed;
  return new Response(JSON.stringify(body), { status, headers });
}

async function getTbcAccessToken(apiKey: string, clientId: string, clientSecret: string) {
  const response = await fetch("https://api.tbcbank.ge/v1/tpay/access-token", {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== "string") {
    console.error("TBC admin reconciliation token request failed:", response.status);
    throw new Error("Payment provider authentication failed.");
  }
  return data.access_token as string;
}

async function activatePaidPromotion(admin: ReturnType<typeof createClient>, orderId: string) {
  const { data, error } = await admin.rpc("activate_paid_listing_promotion", { p_order_id: orderId });
  if (error) {
    console.error("Verified payment promotion activation failed:", error.message);
    return { ok: false, result: "activation_error" };
  }
  if (!data?.ok) console.warn("Verified payment needs promotion review:", orderId, data?.result);
  return data || { ok: false, result: "activation_unavailable" };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return respond(200, { ok: true }, origin);
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." }, origin);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return respond(401, { error: "Please sign in." }, origin);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("TBC_API_KEY");
    const clientId = Deno.env.get("TBC_CLIENT_ID");
    const clientSecret = Deno.env.get("TBC_CLIENT_SECRET");
    if (!supabaseUrl || !serviceRoleKey || !apiKey || !clientId || !clientSecret) {
      return respond(503, { error: "Secure payment reconciliation is not configured." }, origin);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond(401, { error: "Your session is invalid." }, origin);

    const { data: adminRecord, error: adminError } = await admin.from("admin_users")
      .select("user_id").eq("user_id", authData.user.id).maybeSingle();
    if (adminError || !adminRecord) return respond(403, { error: "Administrator access is required." }, origin);

    const body = await req.json().catch(() => null);
    const orderId = typeof body?.order_id === "string" ? body.order_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      return respond(400, { error: "A valid payment order is required." }, origin);
    }

    const { data: order, error: orderError } = await admin.from("service_payment_orders")
      .select("id,status,amount,currency,merchant_payment_id,provider_payment_id,provider_transaction_id,user_id")
      .eq("id", orderId).maybeSingle();
    if (orderError || !order) {
      console.error("Admin reconciliation order lookup failed:", orderError?.message);
      return respond(orderError ? 500 : 404, { error: "Payment order could not be found." }, origin);
    }
    if (!order.provider_payment_id) {
      return respond(409, { error: "This order has no TBC payment reference yet. Do not assume that a charge was made; contact support for investigation." }, origin);
    }

    const accessToken = await getTbcAccessToken(apiKey, clientId, clientSecret);
    const providerResponse = await fetch(
      `https://api.tbcbank.ge/v1/tpay/payments/${encodeURIComponent(order.provider_payment_id)}`,
      { headers: { apikey: apiKey, Authorization: `Bearer ${accessToken}` } },
    );
    const payment = await providerResponse.json().catch(() => ({}));
    if (!providerResponse.ok) {
      console.error("TBC admin reconciliation status lookup failed:", providerResponse.status);
      return respond(502, { error: "TBC could not confirm the payment status. No order changes were made." }, origin);
    }

    if (payment.payId !== order.provider_payment_id ||
        String(payment.currency || "").toUpperCase() !== order.currency ||
        Number(payment.amount) !== Number(order.amount) ||
        (typeof payment.merchantPaymentId === "string" && payment.merchantPaymentId !== order.merchant_payment_id)) {
      console.error("TBC admin reconciliation details mismatch:", order.id);
      return respond(409, { error: "The TBC payment details do not match this stored order. No changes were made." }, origin);
    }

    const now = new Date().toISOString();
    const transactionId = typeof payment.transactionId === "string" ? payment.transactionId : order.provider_transaction_id;
    const transition = getVerifiedPaymentStatusTransition(order.status, payment.status);
    let finalStatus = order.status;
    let changed = false;

    if (transition) {
      const update: Record<string, unknown> = { status: transition, updated_at: now };
      if (typeof payment.transactionId === "string") update.provider_transaction_id = payment.transactionId;
      if (transition === "succeeded" && order.status === "pending") update.paid_at = now;
      const { data: updated, error: updateError } = await admin.from("service_payment_orders")
        .update(update).eq("id", order.id).eq("status", order.status).select("id,status").maybeSingle();
      if (updateError) {
        console.error("TBC verified reconciliation write failed:", updateError.message);
        return respond(500, { error: "TBC verified the payment, but the status could not be saved. Retry reconciliation." }, origin);
      }
      if (updated) {
        finalStatus = updated.status;
        changed = true;
      } else {
        const { data: latest, error: latestError } = await admin.from("service_payment_orders")
          .select("id,status").eq("id", order.id).maybeSingle();
        if (latestError || !latest) return respond(500, { error: "Could not re-read the payment after a concurrent update." }, origin);
        const retryTransition = getVerifiedPaymentStatusTransition(latest.status, payment.status);
        if (retryTransition) {
          const retryUpdate: Record<string, unknown> = { ...update, status: retryTransition };
          const { data: retried, error: retryError } = await admin.from("service_payment_orders")
            .update(retryUpdate).eq("id", order.id).eq("status", latest.status).select("id,status").maybeSingle();
          if (retryError) return respond(500, { error: "Payment status reconciliation failed. Retry shortly." }, origin);
          finalStatus = retried?.status || latest.status;
          changed = !!retried;
        } else {
          finalStatus = latest.status;
        }
      }
    }

    const promotionActivation = ["succeeded", "refunded", "partially_refunded"].includes(finalStatus)
      ? await activatePaidPromotion(admin, order.id)
      : null;
    const auditStatus = changed ? `verified TBC status ${payment.status}; order status ${order.status} -> ${finalStatus}`
      : `verified TBC status ${payment.status}; order status remains ${finalStatus}`;
    const auditPromotion = promotionActivation
      ? ` Promotion activation: ${promotionActivation.result}.`
      : "";
    const { error: auditError } = await admin.from("admin_audit_logs").insert({
      admin_id: authData.user.id,
      target_user_id: order.user_id,
      action: "service_payment_reconciled",
      notes: `Service payment order ${order.id}: ${auditStatus}.${auditPromotion} TBC payment reference: ${order.provider_payment_id}.${transactionId ? ` Transaction reference: ${transactionId}.` : ""}`,
    });
    if (auditError) {
      console.error("Payment reconciliation audit entry failed:", auditError.message);
      return respond(500, { error: "The payment was checked, but its admin audit entry could not be saved. Review the order and audit log before retrying." }, origin);
    }

    return respond(200, {
      ok: true,
      status: finalStatus,
      changed,
      provider_status: payment.status,
      ...(promotionActivation ? { promotion: promotionActivation.result } : {}),
    }, origin);
  } catch (error) {
    console.error("Unexpected TBC admin reconciliation error:", error);
    return respond(500, { error: "Payment reconciliation failed." }, origin);
  }
});
