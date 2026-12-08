/** Store-agnostic plan / subscription model (Google Play now; Apple / Stripe later). */

export type Plan = "trial" | "pro" | "free";

export type Platform = "google_play" | "apple" | "stripe";

export type SubscriptionStatus =
  | "pending"
  | "active"
  | "in_grace_period"
  | "on_hold"
  | "paused"
  | "canceled" // auto-renew turned off, access until expiryTime
  | "expired"
  | "revoked" // refunded / revoked, no access
  | "replaced"; // superseded by an upgrade / downgrade purchase

/** Plain-JS view of a `subscriptions/{id}` document used by the plan logic. */
export interface SubscriptionInfo {
  id: string;
  platform: Platform;
  status: SubscriptionStatus;
  basePlanId: string | null;
  expiryTime: Date | null;
  autoRenewing: boolean;
}

/** Fields of `users/{uid}/private/entitlement` derived from trial + subscriptions. */
export interface DerivedEntitlement {
  plan: Plan;
  proExpiry: Date | null;
  proStatus: SubscriptionStatus | null;
  basePlanId: string | null;
  platform: Platform | null;
  autoRenewing: boolean | null;
  activeSubscriptionId: string | null;
}
