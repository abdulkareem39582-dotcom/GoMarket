import test from "node:test";
import assert from "node:assert/strict";
import { getVerifiedPaymentStatusTransition as transition } from "../supabase/functions/_shared/payment-status-utils.js";
import { paymentMatchesStoredOrder } from "../supabase/functions/_shared/payment-verification-utils.js";

test("maps verified terminal TBC outcomes for pending orders", () => {
  assert.equal(transition("pending", "Succeeded"), "succeeded");
  assert.equal(transition("pending", "Failed"), "failed");
  assert.equal(transition("pending", "Expired"), "expired");
  assert.equal(transition("pending", "Returned"), "refunded");
  assert.equal(transition("pending", "PartialReturned"), "partially_refunded");
});

test("allows a verified full or partial refund after success", () => {
  assert.equal(transition("succeeded", "Returned"), "refunded");
  assert.equal(transition("succeeded", "PartialReturned"), "partially_refunded");
});

test("allows a partial refund to become a full refund", () => {
  assert.equal(transition("partially_refunded", "Returned"), "refunded");
});

test("does not regress terminal outcomes on stale or duplicate callbacks", () => {
  assert.equal(transition("refunded", "Succeeded"), null);
  assert.equal(transition("refunded", "PartialReturned"), null);
  assert.equal(transition("partially_refunded", "Succeeded"), null);
  assert.equal(transition("failed", "Succeeded"), null);
  assert.equal(transition("expired", "Succeeded"), null);
  assert.equal(transition("succeeded", "Succeeded"), null);
});

test("ignores non-final and unknown provider statuses", () => {
  assert.equal(transition("pending", "Processing"), null);
  assert.equal(transition("pending", "WaitingConfirm"), null);
  assert.equal(transition("pending", "unexpected"), null);
});

const order = {
  provider_payment_id: "tbc-pay-123",
  merchant_payment_id: "order-456",
  currency: "GEL",
  amount: 5,
};
const validPayment = {
  payId: "tbc-pay-123",
  merchantPaymentId: "order-456",
  currency: "gel",
  amount: "5.00",
};

test("accepts a TBC response only when all provider references and amounts match", () => {
  assert.equal(paymentMatchesStoredOrder(validPayment, order), true);
});

test("rejects a missing or mismatched merchant order reference", () => {
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, merchantPaymentId: undefined }, order), false);
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, merchantPaymentId: "another-order" }, order), false);
});

test("rejects mismatched payment ID, currency, or amount", () => {
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, payId: "other-payment" }, order), false);
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, currency: "USD" }, order), false);
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, amount: "5.01" }, order), false);
  assert.equal(paymentMatchesStoredOrder({ ...validPayment, amount: "not-a-number" }, order), false);
});
