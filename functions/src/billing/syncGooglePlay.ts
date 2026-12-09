import {logger} from "firebase-functions";
import {HttpsError} from "firebase-functions/v2/https";
import {FieldValue, Timestamp} from "firebase-admin/firestore";
import {db} from "../admin";
import {PLAY_PRODUCT_ID} from "../config";
import {SubscriptionStatus} from "../entitlement/types";
import {EntitlementDto, findUidByAccountHash, recomputeEntitlement} from "../entitlement/store";
import {accountHash, purchaseTokenHash} from "../hash";
import {subscriptionsCol} from "../paths";
import {acknowledgePlaySubscription, getPlaySubscription, googleErrorStatus} from "./playApi";
import {needsAcknowledge, parsePlaySubscription, PlaySubscriptionV2} from "./playMapping";

export interface SyncOptions {
  /** Set when called by the app: the purchase must belong to this user. */
  callerUid?: string;
  /** Force a status (e.g. "revoked" from a revoke / voided-purchase notification). */
  overrideStatus?: SubscriptionStatus;
}

export interface SyncResult {
  uid: string | null;
  subscriptionId: string;
  status: SubscriptionStatus;
  entitlement: EntitlementDto | null;
}

/**
 * Fetches a Google Play subscription, stores it in subscriptions/{sha256(token)},
 * acknowledges it if needed and recomputes the owner's entitlement.
 * Used by verifyGooglePurchase, onPlayNotification and dailyEntitlementCheck.
 */
export async function syncGooglePlaySubscription(
  purchaseToken: string,
  opts: SyncOptions = {},
): Promise<SyncResult> {
  const productId = PLAY_PRODUCT_ID.value();

  let raw: PlaySubscriptionV2;
  try {
    raw = await getPlaySubscription(purchaseToken);
  } catch (err) {
    const status = googleErrorStatus(err);
    logger.error("Google Play subscriptionsv2.get failed", {status, err});
    if (status === 400 || status === 404 || status === 410) {
      throw new HttpsError("invalid-argument", "Unknown or invalid purchase token.");
    }
    throw new HttpsError("unavailable", "Could not verify the purchase. Try again later.");
  }

  const parsed = parsePlaySubscription(raw, productId);
  if (!parsed) {
    throw new HttpsError("invalid-argument", "Purchase is not for the PRO subscription.");
  }

  if (opts.callerUid && parsed.obfuscatedAccountId !== accountHash(opts.callerUid)) {
    logger.warn("obfuscatedAccountId mismatch", {uid: opts.callerUid});
    throw new HttpsError("permission-denied", "This purchase belongs to another account.");
  }

  const id = purchaseTokenHash(purchaseToken);
  const ref = subscriptionsCol().doc(id);
  let status: SubscriptionStatus = opts.overrideStatus ?? parsed.status;

  // Resolve the owner outside the transaction (collection-group query).
  let resolvedUid: string | null = opts.callerUid ?? null;
  if (!resolvedUid && parsed.obfuscatedAccountId) {
    resolvedUid = await findUidByAccountHash(parsed.obfuscatedAccountId);
  }

  const uid = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existingUid: string | null = snap.exists ? (snap.get("uid") ?? null) : null;

    if (opts.callerUid && existingUid && existingUid !== opts.callerUid) {
      throw new HttpsError("already-exists", "This purchase is linked to another account.");
    }
    const owner = existingUid ?? resolvedUid;

    // A refunded / revoked purchase stays revoked; Google reports it as expired / canceled.
    if (snap.get("status") === "revoked" && (status === "canceled" || status === "expired")) {
      status = "revoked";
    }

    tx.set(ref, {
      uid: owner,
      platform: "google_play",
      productId,
      basePlanId: parsed.basePlanId,
      purchaseToken,
      status,
      storeState: raw.subscriptionState ?? null,
      expiryTime: parsed.expiryTime ? Timestamp.fromDate(parsed.expiryTime) : null,
      autoRenewing: parsed.autoRenewing,
      acknowledged: parsed.acknowledged,
      latestOrderId: parsed.latestOrderId,
      linkedPurchaseToken: parsed.linkedPurchaseToken,
      testPurchase: parsed.testPurchase,
      updatedAt: FieldValue.serverTimestamp(),
      ...(snap.exists ? {} : {createdAt: FieldValue.serverTimestamp()}),
    }, {merge: true});
    return owner;
  });

  // Upgrade / downgrade / resubscribe: the old token no longer grants access.
  if (parsed.linkedPurchaseToken) {
    const oldRef = subscriptionsCol().doc(purchaseTokenHash(parsed.linkedPurchaseToken));
    const old = await oldRef.get();
    if (old.exists && old.get("status") !== "revoked") {
      await oldRef.update({status: "replaced", updatedAt: FieldValue.serverTimestamp()});
    }
  }

  // Must acknowledge within 3 days, otherwise Google refunds automatically.
  if (needsAcknowledge(parsed) && !opts.overrideStatus) {
    try {
      await acknowledgePlaySubscription(productId, purchaseToken);
      await ref.update({acknowledged: true, updatedAt: FieldValue.serverTimestamp()});
    } catch (err) {
      // Not fatal: the next RTDN / daily check retries.
      logger.error("Acknowledge failed", {subscriptionId: id, err});
    }
  }

  const entitlement = uid ? await recomputeEntitlement(uid) : null;
  if (!uid) logger.warn("Subscription has no linked user yet", {subscriptionId: id});
  return {uid, subscriptionId: id, status, entitlement};
}
