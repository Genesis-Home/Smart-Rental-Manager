import {logger} from "firebase-functions";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {Timestamp} from "firebase-admin/firestore";
import {db} from "../admin";
import {REGION} from "../config";
import {syncGooglePlaySubscription} from "../billing/syncGooglePlay";
import {EntitlementDoc, recomputeEntitlement} from "../entitlement/store";
import {computePlan} from "../entitlement/logic";
import {subscriptionsCol} from "../paths";

const RECHECK_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const CHUNK = 10;

async function inChunks<T>(items: T[], fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += CHUNK) {
    await Promise.all(items.slice(i, i + CHUNK).map(fn));
  }
}

/**
 * Safety net for missed notifications:
 * 1. Re-fetches from Google every subscription that still grants (or may
 *    regain) access and expires within 2 days or already expired.
 * 2. Moves users whose trial / PRO has ended to "free" (the Security Rules
 *    already lock them by timestamp; this keeps the `plan` label right).
 */
export const dailyEntitlementCheck = onSchedule(
  {schedule: "every day 03:00", timeZone: "UTC", region: REGION, timeoutSeconds: 540},
  async () => {
    const now = new Date();
    const touched = new Set<string>();

    // 1. subscriptions near / past expiry
    const subs = await subscriptionsCol()
      .where("status", "in", ["active", "in_grace_period", "canceled", "on_hold", "paused"])
      .where("expiryTime", "<=", Timestamp.fromMillis(now.getTime() + RECHECK_WINDOW_MS))
      .get();

    let synced = 0;
    let failed = 0;
    await inChunks(subs.docs, async (doc) => {
      if (doc.get("platform") !== "google_play") return;
      try {
        const res = await syncGooglePlaySubscription(doc.get("purchaseToken"));
        if (res.uid) touched.add(res.uid);
        synced++;
      } catch (err) {
        failed++;
        logger.error("Daily re-check failed", {subscriptionId: doc.id, err});
      }
    });

    // 2. plan labels that are out of date
    const ents = await db.collectionGroup("private")
      .where("plan", "in", ["trial", "pro"])
      .get();
    const stale: string[] = [];
    for (const doc of ents.docs) {
      if (doc.id !== "entitlement") continue;
      const uid = doc.ref.parent.parent?.id;
      if (!uid || touched.has(uid)) continue;
      const e = doc.data() as Partial<EntitlementDoc>;
      const plan = computePlan(e.trialEnd?.toDate() ?? null, e.proExpiry?.toDate() ?? null, now);
      if (plan !== e.plan) stale.push(uid);
    }
    await inChunks(stale, async (uid) => {
      await recomputeEntitlement(uid, now);
    });

    logger.info("Daily entitlement check done", {
      subscriptionsChecked: synced, failed, plansUpdated: stale.length,
    });
  },
);
