import {FieldValue, Timestamp, Transaction} from "firebase-admin/firestore";
import {db} from "../admin";
import {TRIAL_MONTHS} from "../config";
import {accountHash} from "../hash";
import {entitlementRef, subscriptionsCol} from "../paths";
import {deriveEntitlement, hasPremiumAccess, trialWindow} from "./logic";
import {Plan, Platform, SubscriptionInfo, SubscriptionStatus} from "./types";

/** Shape of users/{uid}/private/entitlement as stored. */
export interface EntitlementDoc {
  plan: Plan;
  trialStart: Timestamp | null;
  trialEnd: Timestamp | null;
  proExpiry: Timestamp | null;
  proStatus: SubscriptionStatus | null;
  basePlanId: string | null;
  platform: Platform | null;
  autoRenewing: boolean | null;
  activeSubscriptionId: string | null;
  selectedApartmentId: string | null;
  /** sha256(uid) = obfuscatedAccountId sent to the store; used to map RTDNs to users. */
  accountHash: string;
  updatedAt: Timestamp | FieldValue;
}

/** JSON-safe entitlement returned by callables (dates as epoch millis). */
export interface EntitlementDto {
  plan: Plan;
  trialStart: number | null;
  trialEnd: number | null;
  proExpiry: number | null;
  proStatus: SubscriptionStatus | null;
  basePlanId: string | null;
  platform: Platform | null;
  autoRenewing: boolean | null;
  selectedApartmentId: string | null;
}

const toDate = (t: Timestamp | null | undefined): Date | null => (t ? t.toDate() : null);
const toMillis = (t: Timestamp | null | undefined): number | null => (t ? t.toMillis() : null);
const toTs = (d: Date | null): Timestamp | null => (d ? Timestamp.fromDate(d) : null);

export function toDto(e: Partial<EntitlementDoc> | undefined): EntitlementDto {
  return {
    plan: e?.plan ?? "free",
    trialStart: toMillis(e?.trialStart),
    trialEnd: toMillis(e?.trialEnd),
    proExpiry: toMillis(e?.proExpiry),
    proStatus: e?.proStatus ?? null,
    basePlanId: e?.basePlanId ?? null,
    platform: e?.platform ?? null,
    autoRenewing: e?.autoRenewing ?? null,
    selectedApartmentId: e?.selectedApartmentId ?? null,
  };
}

/** Whether the entitlement grants full (trial or PRO) access right now. */
export function entitlementHasPremium(e: Partial<EntitlementDoc> | undefined, now: Date): boolean {
  return hasPremiumAccess(toDate(e?.trialEnd), toDate(e?.proExpiry), now);
}

/**
 * Creates the entitlement with a trial starting at `trialStart` if the user
 * has none yet. Idempotent: never shortens or restarts an existing trial.
 */
export async function ensureEntitlement(uid: string, trialStart: Date): Promise<boolean> {
  const {trialEnd} = trialWindow(trialStart, TRIAL_MONTHS);
  const doc: EntitlementDoc = {
    plan: trialEnd.getTime() > Date.now() ? "trial" : "free",
    trialStart: Timestamp.fromDate(trialStart),
    trialEnd: Timestamp.fromDate(trialEnd),
    proExpiry: null,
    proStatus: null,
    basePlanId: null,
    platform: null,
    autoRenewing: null,
    activeSubscriptionId: null,
    selectedApartmentId: null,
    accountHash: accountHash(uid),
    updatedAt: FieldValue.serverTimestamp(),
  };
  try {
    await entitlementRef(uid).create(doc);
    return true;
  } catch (err) {
    // 6 = ALREADY_EXISTS
    if ((err as {code?: number}).code === 6) return false;
    throw err;
  }
}

export function toSubscriptionInfo(
  id: string,
  data: FirebaseFirestore.DocumentData,
): SubscriptionInfo {
  return {
    id,
    platform: data.platform,
    status: data.status,
    basePlanId: data.basePlanId ?? null,
    expiryTime: toDate(data.expiryTime),
    autoRenewing: data.autoRenewing === true,
  };
}

/**
 * Re-derives plan / PRO fields from the trial and all of the user's
 * subscriptions, and saves them. Safe to call any number of times.
 */
export async function recomputeEntitlement(
  uid: string,
  now: Date = new Date(),
): Promise<EntitlementDto> {
  return db.runTransaction(async (tx: Transaction) => {
    const ref = entitlementRef(uid);
    const [entSnap, subsSnap] = await Promise.all([
      tx.get(ref),
      tx.get(subscriptionsCol().where("uid", "==", uid)),
    ]);
    const current = entSnap.data() as Partial<EntitlementDoc> | undefined;
    const subs = subsSnap.docs.map((d) => toSubscriptionInfo(d.id, d.data()));
    const derived = deriveEntitlement(toDate(current?.trialEnd), subs, now);

    const update: Partial<EntitlementDoc> = {
      plan: derived.plan,
      proExpiry: toTs(derived.proExpiry),
      proStatus: derived.proStatus,
      basePlanId: derived.basePlanId,
      platform: derived.platform,
      autoRenewing: derived.autoRenewing,
      activeSubscriptionId: derived.activeSubscriptionId,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!entSnap.exists) {
      // Should not happen (onUserCreated / migration create it); never grant a trial here.
      Object.assign(update, {
        trialStart: null,
        trialEnd: null,
        selectedApartmentId: null,
        accountHash: accountHash(uid),
      });
    }
    tx.set(ref, update, {merge: true});
    return toDto({...current, ...update});
  });
}

/** Finds the user whose accountHash (= store obfuscatedAccountId) matches. */
export async function findUidByAccountHash(hash: string): Promise<string | null> {
  const snap = await db.collectionGroup("private")
    .where("accountHash", "==", hash)
    .limit(2)
    .get();
  const docs = snap.docs.filter((d) => d.id === "entitlement");
  if (docs.length !== 1) return null;
  return docs[0].ref.parent.parent?.id ?? null;
}
