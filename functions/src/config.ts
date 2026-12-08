import {defineString} from "firebase-functions/params";

/**
 * Deploy-time configuration. Values come from `functions/.env` /
 * `functions/.env.<projectId>` or are prompted for on `firebase deploy`.
 * No secrets live here: Google Play is called with the functions' own
 * service account (Application Default Credentials).
 */
export const REGION = "us-central1";

/** Android applicationId of the app on Google Play. */
export const PLAY_PACKAGE_NAME = defineString("PLAY_PACKAGE_NAME", {
  default: "com.smartrentalmanager",
  description: "Android package name of the app on Google Play",
});

/** Subscription product id configured in Play Console. */
export const PLAY_PRODUCT_ID = defineString("PLAY_PRODUCT_ID", {
  default: "pro_subscription",
  description: "Google Play subscription product id for PRO",
});

/**
 * IANA timezone used to decide what "today" is when counting active bookings.
 */
export const APP_TIMEZONE = defineString("APP_TIMEZONE", {
  default: "Europe/Athens",
  description: "Timezone used to decide whether a booking is still active",
});

/**
 * Pub/Sub topic that Google Play Real-time Developer Notifications publish
 * to (same GCP project). Must exist before deploying.
 * Read at deploy time, so it is a plain env var with a default.
 */
export const PLAY_RTDN_TOPIC = process.env.PLAY_RTDN_TOPIC || "play-billing-rtdn";

/** Length of the free trial given to every new account. */
export const TRIAL_MONTHS = 6;
