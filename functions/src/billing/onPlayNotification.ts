import {logger} from "firebase-functions";
import {onMessagePublished} from "firebase-functions/v2/pubsub";
import {PLAY_PACKAGE_NAME, PLAY_RTDN_TOPIC, REGION} from "../config";
import {
  RTDN_SUBSCRIPTION_REVOKED,
  RtdnMessage,
  VOIDED_PRODUCT_TYPE_SUBSCRIPTION,
} from "./playMapping";
import {syncGooglePlaySubscription} from "./syncGooglePlay";

/**
 * Google Play Real-time Developer Notifications (renewed, canceled, expired,
 * grace period, on hold, paused, revoked, refunds...). The message only says
 * "something changed", so we always re-fetch the subscription from Google.
 * Not retried: the daily check is the safety net.
 */
export const onPlayNotification = onMessagePublished(
  {topic: PLAY_RTDN_TOPIC, region: REGION},
  async (event) => {
    let msg: RtdnMessage;
    try {
      msg = event.data.message.json as RtdnMessage;
    } catch (err) {
      logger.error("RTDN: cannot decode message", {err});
      return;
    }

    if (msg.packageName && msg.packageName !== PLAY_PACKAGE_NAME.value()) {
      logger.warn("RTDN for another package ignored", {packageName: msg.packageName});
      return;
    }
    if (msg.testNotification) {
      logger.info("RTDN test notification received");
      return;
    }

    try {
      const sub = msg.subscriptionNotification;
      if (sub?.purchaseToken) {
        const revoked = sub.notificationType === RTDN_SUBSCRIPTION_REVOKED;
        const res = await syncGooglePlaySubscription(sub.purchaseToken, {
          overrideStatus: revoked ? "revoked" : undefined,
        });
        logger.info("RTDN subscription synced", {
          notificationType: sub.notificationType,
          subscriptionId: res.subscriptionId,
          status: res.status,
          uid: res.uid,
        });
        return;
      }

      const voided = msg.voidedPurchaseNotification;
      if (voided?.purchaseToken && voided.productType === VOIDED_PRODUCT_TYPE_SUBSCRIPTION) {
        const res = await syncGooglePlaySubscription(voided.purchaseToken, {
          overrideStatus: "revoked",
        });
        logger.info("RTDN voided subscription", {subscriptionId: res.subscriptionId});
      }
    } catch (err) {
      logger.error("RTDN processing failed", {err});
    }
  },
);
