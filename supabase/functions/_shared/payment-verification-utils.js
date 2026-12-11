/**
 * Validate every provider-controlled identifier and monetary field against the
 * immutable order created by GoMarket before changing financial state.
 */
export function paymentMatchesStoredOrder(payment, order) {
  if (!payment || !order) return false;
  return typeof payment.payId === "string" &&
    payment.payId === order.provider_payment_id &&
    typeof payment.merchantPaymentId === "string" &&
    payment.merchantPaymentId === order.merchant_payment_id &&
    typeof payment.currency === "string" &&
    payment.currency.toUpperCase() === order.currency &&
    Number.isFinite(Number(payment.amount)) &&
    Number(payment.amount) === Number(order.amount);
}
