import { createClient } from "npm:@supabase/supabase-js@2";
import { getVerifiedPaymentStatusTransition } from "../_shared/payment-status-utils.js";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function allowedRequestOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const allowedOrigin = Deno.env.get("APP_ORIGIN") || "https://go-market-one.vercel.app";
  return origin === allowedOrigin || origin === "capacitor://localhost" || origin === "http://localhost"
    ? origin
    : null;
}

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  const headers: Record<string, string> = {
    ...corsHeaders,
    "Content-Type": "application/json",
    "Vary": "Origin",
  };
  const allowedOrigin = allowedRequestOrigin(origin);
  if (allowedOrigin) headers["Access-Control-Allow-Origin"] = allowedOrigin;
  return new Response(JSON.stringify(body), { status, headers });
}

function configuredAmount(): number | null {
  const raw = Deno.env.get("TBC_FEATURED_7D_AMOUNT_GEL") || "";
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? Number(amount.toFixed(2)) : null;
}

async function getTbcAccessToken(apiKey: string, clientId: string, clientSecret: string) {
  const form = new URLSearchParams({ client_id: clientId, client_secret: clientSecret });
  const response = await fetch("https://api.tbcbank.ge/v1/tpay/access-token", {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== "string") {
    console.error("TBC access-token request failed:", response.status);
    throw new Error("Payment provider authentication failed.");
  }
  return data.access_token as string;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    const allowedOrigin = allowedRequestOrigin(origin);
    return new Response("ok", {
      headers: { ...corsHeaders, "Vary": "Origin", ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}) },
    });
  }
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." }, origin);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return respond(401, { error: "Please sign in to continue." }, origin);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("TBC_API_KEY");
    const clientId = Deno.env.get("TBC_CLIENT_ID");
    const clientSecret = Deno.env.get("TBC_CLIENT_SECRET");
    const callbackUrl = Deno.env.get("TBC_CALLBACK_URL");
    const returnUrl = Deno.env.get("GO_MARKET_PAYMENT_RETURN_URL");
    const amount = configuredAmount();

    if (!supabaseUrl || !serviceRoleKey) return respond(500, { error: "Payment service is not configured." }, origin);
    if (!apiKey || !clientId || !clientSecret || !callbackUrl || !returnUrl || !amount) {
      return respond(503, { error: "Paid promotions are not available yet. Merchant setup and service pricing are still pending." }, origin);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond(401, { error: "Your session is invalid. Please sign in again." }, origin);

    const body = await req.json().catch(() => null);
    const listingId = typeof body?.listing_id === "string" ? body.listing_id : "";
    const serviceCode = body?.service_code;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(listingId)) {
      return respond(400, { error: "A valid listing is required." }, origin);
    }
    if (serviceCode !== "featured_7_days") return respond(400, { error: "Unsupported paid service." }, origin);

    const { data: listing, error: listingError } = await admin
      .from("listings").select("id,user_id,status,title").eq("id", listingId).maybeSingle();
    if (listingError) {
      console.error("Listing lookup failed:", listingError.message);
      return respond(500, { error: "Could not verify the listing." }, origin);
    }
    if (!listing || listing.user_id !== authData.user.id || listing.status !== "active") {
      return respond(403, { error: "You can only promote your own active listing." }, origin);
    }

    // Do not sell a second featured period while a free or paid promotion is
    // already pending/active for this listing.
    const { data: openPromotion, error: promotionError } = await admin
      .from("listing_promotions")
      .select("id,status")
      .eq("listing_id", listing.id)
      .in("status", ["pending", "active"])
      .limit(1)
      .maybeSingle();
    if (promotionError) {
      console.error("Existing listing promotion lookup failed:", promotionError.message);
      return respond(503, { error: "Promotion eligibility could not be checked. Please try again later." }, origin);
    }
    if (openPromotion) {
      return respond(409, { error: "This listing already has a pending or active promotion. Wait until it is reviewed or expires before purchasing another." }, origin);
    }

    // Fail closed when a checkout is already pending for this seller/listing.
    // The partial unique index below is the concurrency-safe backstop for two
    // requests that pass this read at the same time.
    const { data: pendingOrder, error: pendingOrderError } = await admin
      .from("service_payment_orders")
      .select("id,status,amount,currency,provider_payment_id")
      .eq("user_id", authData.user.id)
      .eq("listing_id", listing.id)
      .eq("service_code", serviceCode)
      .eq("status", "pending")
      .limit(1)
      .maybeSingle();
    if (pendingOrderError) {
      console.error("Pending payment order lookup failed:", pendingOrderError.message);
      return respond(500, { error: "Could not check for an existing payment." }, origin);
    }
    if (pendingOrder) {
      // Reconcile abandoned browser sessions against TBC before deciding whether
      // another checkout can start. Never infer expiry from age alone.
      if (!pendingOrder.provider_payment_id) {
        return respond(409, {
          error: "A payment session is still being prepared. If this message remains after 15 minutes, contact GoMarket support before trying again.",
        }, origin);
      }

      const reconcileToken = await getTbcAccessToken(apiKey, clientId, clientSecret);
      const reconcileResponse = await fetch(
        `https://api.tbcbank.ge/v1/tpay/payments/${encodeURIComponent(pendingOrder.provider_payment_id)}`,
        { headers: { apikey: apiKey, Authorization: `Bearer ${reconcileToken}` } },
      );
      const providerPayment = await reconcileResponse.json().catch(() => ({}));
      if (!reconcileResponse.ok) {
        console.error("Pending TBC payment reconciliation failed:", reconcileResponse.status);
        return respond(502, { error: "The bank payment status could not be checked. Please try again shortly." }, origin);
      }
      if (providerPayment.payId !== pendingOrder.provider_payment_id ||
          String(providerPayment.currency || "").toUpperCase() !== pendingOrder.currency ||
          Number(providerPayment.amount) !== Number(pendingOrder.amount)) {
        console.error("Pending TBC payment does not match stored order:", pendingOrder.id);
        return respond(409, { error: "The bank payment details do not match this order. Please contact support." }, origin);
      }

      const reconciledStatus = getVerifiedPaymentStatusTransition("pending", providerPayment.status);
      if (reconciledStatus) {
        const reconciledAt = new Date().toISOString();
        const orderUpdate: Record<string, unknown> = {
          status: reconciledStatus,
          updated_at: reconciledAt,
        };
        if (typeof providerPayment.transactionId === "string") {
          orderUpdate.provider_transaction_id = providerPayment.transactionId;
        }
        if (reconciledStatus === "succeeded") orderUpdate.paid_at = reconciledAt;

        const { data: reconciledOrder, error: reconcileUpdateError } = await admin
          .from("service_payment_orders")
          .update(orderUpdate)
          .eq("id", pendingOrder.id)
          .eq("status", "pending")
          .select("id,status")
          .maybeSingle();
        if (reconcileUpdateError) {
          console.error("Could not save reconciled TBC status:", reconcileUpdateError.message);
          return respond(500, { error: "The bank status was verified but could not be saved. Please contact support." }, origin);
        }
        if (!reconciledOrder) {
          return respond(409, { error: "This payment is being updated. Please refresh your payment history before trying again." }, origin);
        }
        if (reconciledStatus === "succeeded") {
          const { data: activation, error: activationError } = await admin.rpc(
            "activate_paid_listing_promotion",
            { p_order_id: pendingOrder.id },
          );
          if (activationError || !activation?.ok) {
            console.error("Verified payment promotion activation needs review:", activationError?.message || activation?.result);
          }
        }
        if (reconciledStatus !== "failed" && reconciledStatus !== "expired") {
          return respond(409, {
            error: reconciledStatus === "succeeded"
              ? "The bank confirms this payment succeeded. Please refresh your payment history before starting another checkout."
              : "The previous payment was returned. Please contact GoMarket support before starting another checkout.",
          }, origin);
        }
      } else {
        return respond(409, {
          error: "The previous bank payment is not yet final. Please finish it or wait for the bank to expire it before starting another checkout.",
        }, origin);
      }
    }

    const { data: order, error: orderError } = await admin.from("service_payment_orders").insert({
      user_id: authData.user.id,
      listing_id: listing.id,
      service_code: serviceCode,
      amount,
      currency: "GEL",
    }).select("id,merchant_payment_id,amount,currency").single();
    if (orderError || !order) {
      if (orderError?.code === "23505") {
        return respond(409, {
          error: "A payment is already pending for this listing. Please wait for it to finish before starting another.",
        }, origin);
      }
      console.error("Payment order creation failed:", orderError?.message);
      return respond(500, { error: "Could not create a payment order." }, origin);
    }

    try {
      const accessToken = await getTbcAccessToken(apiKey, clientId, clientSecret);
      const paymentResponse = await fetch("https://api.tbcbank.ge/v1/tpay/payments", {
        method: "POST",
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: { currency: "GEL", total: amount },
          returnurl: returnUrl,
          callbackUrl,
          expirationMinutes: 12,
          preAuth: false,
          language: "EN",
          merchantPaymentId: order.merchant_payment_id,
          description: "GoMarket featured listing",
        }),
      });
      const payment = await paymentResponse.json().catch(() => ({}));
      const approvalUrl = Array.isArray(payment.links)
        ? payment.links.find((link: { rel?: string; uri?: string }) => link.rel === "approval_url")?.uri
        : null;
      if (!paymentResponse.ok || typeof payment.payId !== "string" ||
          typeof approvalUrl !== "string" || !approvalUrl.startsWith("https://tpay.tbcbank.ge/")) {
        console.error("TBC payment initiation failed:", paymentResponse.status);
        await admin.from("service_payment_orders").update({ status: "failed" }).eq("id", order.id);
        return respond(502, { error: "The bank could not start this payment. Please try again later." }, origin);
      }

      const { error: updateError } = await admin.from("service_payment_orders")
        .update({ provider_payment_id: payment.payId, updated_at: new Date().toISOString() })
        .eq("id", order.id);
      if (updateError) {
        console.error("Could not attach TBC payment ID to order:", updateError.message);
        return respond(502, { error: "Payment setup could not be completed. Please contact support before retrying." }, origin);
      }
      return respond(200, { ok: true, order_id: order.id, approval_url: approvalUrl }, origin);
    } catch (providerError) {
      await admin.from("service_payment_orders").update({ status: "failed" }).eq("id", order.id);
      throw providerError;
    }
  } catch (error) {
    console.error("Unexpected TBC payment initiation error:", error);
    return respond(500, { error: "An unexpected payment error occurred." }, origin);
  }
});
