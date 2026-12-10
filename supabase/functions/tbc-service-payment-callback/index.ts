import { createClient } from "npm:@supabase/supabase-js@2";
import { getVerifiedPaymentStatusTransition } from "../_shared/payment-status-utils.js";

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function getTbcAccessToken(apiKey: string, clientId: string, clientSecret: string) {
  const response = await fetch("https://api.tbcbank.ge/v1/tpay/access-token", {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== "string") {
    console.error("TBC callback token request failed:", response.status);
    throw new Error("Could not authenticate with payment provider.");
  }
  return data.access_token as string;
}

async function activatePaidPromotion(admin: ReturnType<typeof createClient>, orderId: string) {
  const { data, error } = await admin.rpc("activate_paid_listing_promotion", { p_order_id: orderId });
  if (error) {
    console.error("Verified payment promotion activation failed:", error.message);
    return { ok: false, result: "activation_error" };
  }
  if (!data?.ok) {
    console.warn("Verified payment needs promotion review:", orderId, data?.result);
  }
  return data || { ok: false, result: "activation_unavailable" };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("TBC_API_KEY");
    const clientId = Deno.env.get("TBC_CLIENT_ID");
    const clientSecret = Deno.env.get("TBC_CLIENT_SECRET");
    if (!supabaseUrl || !serviceRoleKey || !apiKey || !clientId || !clientSecret) {
      console.error("TBC callback is missing server configuration.");
      return respond(503, { error: "Payment verification is not configured." });
    }

    const body = await req.json().catch(() => null);
    const paymentId = typeof body?.PaymentId === "string" ? body.PaymentId : "";
    if (!paymentId || paymentId.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(paymentId)) {
      return respond(400, { error: "Invalid payment reference." });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: order, error: orderError } = await admin.from("service_payment_orders")
      .select("id,status,amount,currency,provider_payment_id")
      .eq("provider_payment_id", paymentId)
      .maybeSingle();
    if (orderError) {
      console.error("Payment order lookup failed:", orderError.message);
      return respond(500, { error: "Could not locate payment order." });
    }
    if (!order) return respond(404, { error: "Payment order not found." });
    const accessToken = await getTbcAccessToken(apiKey, clientId, clientSecret);
    const statusResponse = await fetch(
      `https://api.tbcbank.ge/v1/tpay/payments/${encodeURIComponent(paymentId)}`,
      { headers: { apikey: apiKey, Authorization: `Bearer ${accessToken}` } },
    );
    const payment = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) {
      console.error("TBC payment status lookup failed:", statusResponse.status);
      return respond(502, { error: "Payment provider status could not be verified." });
    }

    if (payment.payId !== paymentId ||
        String(payment.currency || "").toUpperCase() !== order.currency ||
        Number(payment.amount) !== Number(order.amount)) {
      console.error("TBC payment does not match stored order:", order.id);
      return respond(409, { error: "Payment details do not match the order." });
    }

    const nextStatus = getVerifiedPaymentStatusTransition(order.status, payment.status);
    if (!nextStatus) {
      // Repeated success callbacks may retry a previously interrupted activation.
      // The database function is idempotent and refuses unverified/refunded orders.
      const activation = ["succeeded", "refunded", "partially_refunded"].includes(order.status)
        ? await activatePaidPromotion(admin, order.id)
        : null;
      // Keep terminal outcomes stable, but permit TBC-confirmed refunds after a
      // previously recorded success (including partial -> full refund).
      return respond(200, {
        ok: true,
        status: order.status,
        unchanged: true,
        ...(activation ? { promotion: activation.result } : {}),
      });
    }

    const now = new Date().toISOString();
    const update: Record<string, unknown> = {
      status: nextStatus,
      updated_at: now,
    };
    if (typeof payment.transactionId === "string") {
      update.provider_transaction_id = payment.transactionId;
    }
    // Preserve the original paid timestamp when a later refund notification arrives.
    if (nextStatus === "succeeded") update.paid_at = now;

    const { data: updated, error: updateError } = await admin.from("service_payment_orders")
      .update(update)
      .eq("id", order.id)
      .eq("status", order.status)
      .select("id,status")
      .maybeSingle();

    if (updateError) {
      console.error("Verified payment order update failed:", updateError.message);
      return respond(500, { error: "Verified payment could not be recorded." });
    }
    if (updated) {
      const activation = ["succeeded", "refunded", "partially_refunded"].includes(updated.status)
        ? await activatePaidPromotion(admin, order.id)
        : null;
      return respond(200, {
        ok: true,
        status: updated.status,
        ...(activation ? { promotion: activation.result } : {}),
      });
    }

    // Another callback may have changed the order between our read and update.
    // Re-read and re-evaluate the already-verified TBC status once so a refund
    // arriving alongside a success notification is not silently lost.
    const { data: latestOrder, error: latestOrderError } = await admin.from("service_payment_orders")
      .select("id,status")
      .eq("id", order.id)
      .maybeSingle();
    if (latestOrderError || !latestOrder) {
      console.error("Payment order could not be re-read after a concurrent update:", latestOrderError?.message);
      return respond(500, { error: "Payment status could not be reconciled." });
    }

    const retryStatus = getVerifiedPaymentStatusTransition(latestOrder.status, payment.status);
    if (!retryStatus) {
      return respond(200, { ok: true, status: latestOrder.status, unchanged: true });
    }

    const { data: retried, error: retryError } = await admin.from("service_payment_orders")
      .update({ ...update, status: retryStatus })
      .eq("id", order.id)
      .eq("status", latestOrder.status)
      .select("id,status")
      .maybeSingle();
    if (retryError) {
      console.error("Concurrent payment status reconciliation failed:", retryError.message);
      return respond(500, { error: "Payment status could not be reconciled." });
    }
    const finalStatus = retried?.status || latestOrder.status;
    const activation = ["succeeded", "refunded", "partially_refunded"].includes(finalStatus)
      ? await activatePaidPromotion(admin, order.id)
      : null;
    return respond(200, {
      ok: true,
      status: finalStatus,
      ...(activation ? { promotion: activation.result } : {}),
    });
  } catch (error) {
    console.error("Unexpected TBC callback verification error:", error);
    return respond(500, { error: "Payment verification failed." });
  }
});
