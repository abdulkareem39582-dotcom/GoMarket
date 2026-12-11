const PROVIDER_STATUS_MAP = Object.freeze({
  Succeeded: "succeeded",
  Failed: "failed",
  Expired: "expired",
  Returned: "refunded",
  PartialReturned: "partially_refunded",
});

/**
 * Returns the next order status only for a verified TBC payment status.
 * Refunds may follow a recorded success; stale callbacks cannot undo refunds
 * or move other terminal states backwards.
 */
export function getVerifiedPaymentStatusTransition(currentStatus, providerStatus) {
  const nextStatus = PROVIDER_STATUS_MAP[providerStatus];
  if (!nextStatus) return null;

  if (currentStatus === "pending") return nextStatus;
  if (currentStatus === "succeeded" &&
      (nextStatus === "refunded" || nextStatus === "partially_refunded")) {
    return nextStatus;
  }
  if (currentStatus === "partially_refunded" && nextStatus === "refunded") {
    return nextStatus;
  }
  return null;
}
