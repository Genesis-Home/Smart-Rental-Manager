import {logger} from "firebase-functions";
import {FieldValue, Timestamp} from "firebase-admin/firestore";
import {getStorage} from "firebase-admin/storage";
import {db} from "../admin";
import {cancelPlaySubscription} from "../billing/playApi";
import {emailKey} from "../hash";
import {
  entitlementRef,
  propertiesCol,
  schedulesCol,
  subscriptionsCol,
  trialHistoryRef,
} from "../paths";

/** How recently the user must have entered their password to delete the account. */
export const RECENT_LOGIN_SECONDS = 5 * 60;

/** Subscription states in which Google Play would still charge the user again. */
const RENEWING_STATUSES = new Set(["active", "in_grace_period", "on_hold", "paused"]);

/** Whether the ID token's sign-in time (`auth_time`, seconds) is recent enough. */
export function isRecentLogin(authTimeSeconds: unknown, nowMs: number): boolean {
  if (typeof authTimeSeconds !== "number" || !Number.isFinite(authTimeSeconds)) return false;
  const age = nowMs / 1000 - authTimeSeconds;
  return age >= -60 && age <= RECENT_LOGIN_SECONDS;
}

/**
 * Object path inside `bucket` of a Firebase Storage download URL
 * (https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<encoded path>?...).
 * Returns null for anything else, including files in other buckets.
 */
export function storagePathFromUrl(url: unknown, bucket: string): string | null {
  if (typeof url !== "string") return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "firebasestorage.googleapis.com") return null;
  const match = /^\/v0\/b\/([^/]+)\/o\/([^/]+)$/.exec(parsed.pathname);
  if (!match || decodeURIComponent(match[1]) !== bucket) return null;
  const path = decodeURIComponent(match[2]);
  return path.length > 0 ? path : null;
}

/** All image URLs of a property or booking document. */
export function imageUrls(data: FirebaseFirestore.DocumentData | undefined): string[] {
  if (!data) return [];
  const urls: unknown[] = [
    ...(Array.isArray(data.images) ? data.images : []),
    ...(Array.isArray(data.imagesBefore) ? data.imagesBefore : []),
    ...(Array.isArray(data.imagesAfter) ? data.imagesAfter : []),
  ];
  return urls.filter((u): u is string => typeof u === "string");
}

/**
 * Remembers the trial window under the hashed email, so signing up again with
 * the same email continues the old trial instead of starting a new one.
 */
async function rememberTrial(uid: string, email: string | undefined): Promise<void> {
  if (!email) return;
  const ent = await entitlementRef(uid).get();
  const trialStart = ent.get("trialStart") as Timestamp | null | undefined;
  const trialEnd = ent.get("trialEnd") as Timestamp | null | undefined;
  if (!trialStart || !trialEnd) return;

  const ref = trialHistoryRef(emailKey(email));
  await db.runTransaction(async (tx) => {
    const prev = await tx.get(ref);
    const prevStart = prev.get("trialStart") as Timestamp | undefined;
    // Keep the earliest trial if the email was already used before.
    if (prevStart && prevStart.toMillis() <= trialStart.toMillis()) return;
    tx.set(ref, {trialStart, trialEnd, deletedAt: FieldValue.serverTimestamp()});
  });
}

/** Turns off auto-renew of the user's Google Play subscriptions (best effort). */
async function cancelRenewingSubscriptions(
  subs: FirebaseFirestore.QueryDocumentSnapshot[],
): Promise<number> {
  let failed = 0;
  for (const sub of subs) {
    const d = sub.data();
    if (d.platform !== "google_play" || d.autoRenewing !== true) continue;
    if (!RENEWING_STATUSES.has(d.status) || !d.purchaseToken || !d.productId) continue;
    try {
      await cancelPlaySubscription(d.productId, d.purchaseToken);
    } catch (err) {
      failed++;
      logger.error("Could not cancel subscription on account deletion", {
        subscriptionId: sub.id, err,
      });
    }
  }
  return failed;
}

export interface DeletionSummary {
  properties: number;
  bookings: number;
  contacts: number;
  files: number;
  subscriptionCancelFailures: number;
}

/**
 * Deletes everything stored for a user: apartments, bookings, contacts,
 * reminders, notifications, uploaded photos, subscriptions and the user
 * document with its private sub-collection. Safe to run again after a
 * partial failure. Does not delete the Auth account.
 */
export async function deleteUserData(
  uid: string,
  email: string | undefined,
): Promise<DeletionSummary> {
  await rememberTrial(uid, email);

  const [properties, bookings, contacts, reminders, delivered, subs, userDoc] = await Promise.all([
    propertiesCol().where("createdBy", "==", uid).get(),
    schedulesCol().where("createdBy", "==", uid).get(),
    db.collection("contacts").where("createdBy", "==", uid).get(),
    db.collection("scheduledNotifications").where("userId", "==", uid).get(),
    db.collection("deliveredNotifications").where("userId", "==", uid).get(),
    subscriptionsCol().where("uid", "==", uid).get(),
    db.collection("users").doc(uid).get(),
  ]);

  const subscriptionCancelFailures = await cancelRenewingSubscriptions(subs.docs);

  // Photos: collect before the documents that reference them are gone.
  const bucket = getStorage().bucket();
  const paths = new Set<string>();
  const addUrl = (url: unknown) => {
    const path = storagePathFromUrl(url, bucket.name);
    if (path) paths.add(path);
  };
  properties.docs.forEach((d) => imageUrls(d.data()).forEach(addUrl));
  bookings.docs.forEach((d) => imageUrls(d.data()).forEach(addUrl));
  addUrl(userDoc.get("profilePhoto"));

  const writer = db.bulkWriter();
  for (const snap of [properties, bookings, contacts, reminders, delivered, subs]) {
    snap.docs.forEach((d) => writer.delete(d.ref));
  }
  await writer.close();

  // users/{uid} and users/{uid}/private/* (entitlement).
  await db.recursiveDelete(db.collection("users").doc(uid));

  let files = 0;
  await Promise.all([...paths].map(async (path) => {
    try {
      await bucket.file(path).delete({ignoreNotFound: true});
      files++;
    } catch (err) {
      logger.error("Could not delete file on account deletion", {path, err});
    }
  }));

  return {
    properties: properties.size,
    bookings: bookings.size,
    contacts: contacts.size,
    files,
    subscriptionCancelFailures,
  };
}
