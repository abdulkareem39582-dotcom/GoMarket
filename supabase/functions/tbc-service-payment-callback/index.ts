import { createClient } from "npm:@supabase/supabase-js@2";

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
    if (order.status !== "pending") return respond(200, { ok: true, already_processed: true });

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

    const statusMap: Record<string, string> = {
      Succeeded: "succeeded",
      Failed: "failed",
      Expired: "expired",
      Returned: "refunded",
      PartialReturned: "partially_refunded",
    };
    const nextStatus = statusMap[payment.status];
    if (!nextStatus) return respond(200, { ok: true, pending: true });

    const now = new Date().toISOString();
    const { data: updated, error: updateError } = await admin.from("service_payment_orders")
      .update({
        status: nextStatus,
        provider_transaction_id: typeof payment.transactionId === "string" ? payment.transactionId : null,
        paid_at: nextStatus === "succeeded" ? now : null,
        updated_at: now,
      })
      .eq("id", order.id)
      .eq("status", "pending")
      .select("id,status")
      .maybeSingle();

    if (updateError) {
      console.error("Verified payment order update failed:", updateError.message);
      return respond(500, { error: "Verified payment could not be recorded." });
    }
    return respond(200, { ok: true, status: updated?.status || "already_processed" });
  } catch (error) {
    console.error("Unexpected TBC callback verification error:", error);
    return respond(500, { error: "Payment verification failed." });
  }
});
