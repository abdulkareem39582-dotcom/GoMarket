// Optional backend integrations stay off until their matching database migrations
// and end-to-end acceptance tests have been deployed in the target environment.
const viteEnv = import.meta.env ?? {};

export const featureFlags = Object.freeze({
  userActivityTracking: viteEnv.VITE_ENABLE_USER_ACTIVITY_TRACKING === "true",
  marketplaceTransactions: viteEnv.VITE_ENABLE_MARKETPLACE_TRANSACTIONS === "true",
  servicePaymentOrders: viteEnv.VITE_ENABLE_SERVICE_PAYMENT_ORDERS === "true",
});
