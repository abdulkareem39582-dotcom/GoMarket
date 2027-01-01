// Client-only MVP gates for deferred features: seller identity verification, listing promotions,
// paid-service payments, chat-theme customization and new voice recording. No hosted schema,
// RLS or Storage policy is changed by these flags; direct API access may remain possible where
// hosted policies permit it. Existing voice-message playback is intentionally preserved.
export const SELLER_IDENTITY_VERIFICATION_ENABLED = false;
export const LISTING_PROMOTIONS_ENABLED = false;
export const SERVICE_PAYMENTS_ENABLED = false;
export const CHAT_THEMES_ENABLED = false;
export const VOICE_MESSAGE_RECORDING_ENABLED = false;
