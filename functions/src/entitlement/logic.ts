import {
  DerivedEntitlement,
  Plan,
  SubscriptionInfo,
  SubscriptionStatus,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Free plan: max number of active bookings (across all apartments). */
export const FREE_MAX_ACTIVE_BOOKINGS = 1;

/** Statuses that still give PRO access until `expiryTime`. */
export const ENTITLING_STATUSES: ReadonlySet<SubscriptionStatus> = new Set([
  "active",
  "in_grace_period",
  "canceled",
]);

/**
 * While Google retries a failed renewal (grace period) the user keeps access.
 * We extend access by at least this much from "now"; the RTDN for
 * on_hold / recovered and the daily check then correct it.
 */
export const GRACE_ACCESS_MS = DAY_MS;

/** Adds calendar months in UTC, clamping to the last day of the month (Aug 31 + 6 = Feb 28/29). */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(
    result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function trialWindow(start: Date, months: number): {trialStart: Date; trialEnd: Date} {
  return {trialStart: start, trialEnd: addMonths(start, months)};
}

/** Until when a single subscription gives access, or null if it gives none. */
export function subscriptionAccessUntil(sub: SubscriptionInfo, now: Date): Date | null {
  if (!ENTITLING_STATUSES.has(sub.status) || !sub.expiryTime) return null;
  if (sub.status === "in_grace_period") {
    return new Date(Math.max(sub.expiryTime.getTime(), now.getTime() + GRACE_ACCESS_MS));
  }
  return sub.expiryTime;
}

/** The subscription that gives the longest access right now, if any. */
export function bestSubscription(
  subs: SubscriptionInfo[],
  now: Date,
): {sub: SubscriptionInfo; accessUntil: Date} | null {
  let best: {sub: SubscriptionInfo; accessUntil: Date} | null = null;
  for (const sub of subs) {
    const until = subscriptionAccessUntil(sub, now);
    if (!until || until.getTime() <= now.getTime()) continue;
    if (!best || until.getTime() > best.accessUntil.getTime()) {
      best = {sub, accessUntil: until};
    }
  }
  return best;
}

/** PRO wins over trial; trial over free. Mirrors the Security Rules check. */
export function computePlan(
  trialEnd: Date | null,
  proExpiry: Date | null,
  now: Date,
): Plan {
  if (proExpiry && proExpiry.getTime() > now.getTime()) return "pro";
  if (trialEnd && trialEnd.getTime() > now.getTime()) return "trial";
  return "free";
}

export function hasPremiumAccess(
  trialEnd: Date | null,
  proExpiry: Date | null,
  now: Date,
): boolean {
  return computePlan(trialEnd, proExpiry, now) !== "free";
}

/** Derives the PRO / plan fields of the entitlement from the trial and all subscriptions. */
export function deriveEntitlement(
  trialEnd: Date | null,
  subs: SubscriptionInfo[],
  now: Date,
): DerivedEntitlement {
  const best = bestSubscription(subs, now);
  const proExpiry = best ? best.accessUntil : null;
  return {
    plan: computePlan(trialEnd, proExpiry, now),
    proExpiry,
    proStatus: best ? best.sub.status : null,
    basePlanId: best ? best.sub.basePlanId : null,
    platform: best ? best.sub.platform : null,
    autoRenewing: best ? best.sub.autoRenewing : null,
    activeSubscriptionId: best ? best.sub.id : null,
  };
}
