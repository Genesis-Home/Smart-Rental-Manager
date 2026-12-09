/**
 * Google Play subscription configuration.
 * Prices are NOT stored here: they always come from Google Play (localized).
 */
export const PRO_PRODUCT_ID = "pro_subscription";

/** Base plans of PRO_PRODUCT_ID, in display order. */
export const PRO_BASE_PLAN_IDS = [
  "pro-1-month",
  "pro-3-months",
  "pro-6-months",
  "pro-12-months",
] as const;

/** Free plan: max active bookings (end date today or later), across all apartments. */
export const FREE_MAX_ACTIVE_BOOKINGS = 1;

/** Region of the callable Cloud Functions. */
export const FUNCTIONS_REGION = "us-central1";
