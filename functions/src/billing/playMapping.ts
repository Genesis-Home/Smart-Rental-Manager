import {SubscriptionStatus} from "../entitlement/types";

/** Subset of purchases.subscriptionsv2.get (SubscriptionPurchaseV2) that we use. */
export interface PlaySubscriptionV2 {
  subscriptionState?: string | null;
  acknowledgementState?: string | null;
  linkedPurchaseToken?: string | null;
  latestOrderId?: string | null;
  testPurchase?: object | null;
  externalAccountIdentifiers?: {
    obfuscatedExternalAccountId?: string | null;
  } | null;
  lineItems?: Array<{
    productId?: string | null;
    expiryTime?: string | null;
    autoRenewingPlan?: {autoRenewEnabled?: boolean | null} | null;
    offerDetails?: {basePlanId?: string | null; offerId?: string | null} | null;
  }> | null;
}

export interface ParsedPlaySubscription {
  status: SubscriptionStatus;
  productId: string;
  basePlanId: string | null;
  expiryTime: Date | null;
  autoRenewing: boolean;
  acknowledged: boolean;
  obfuscatedAccountId: string | null;
  linkedPurchaseToken: string | null;
  latestOrderId: string | null;
  testPurchase: boolean;
}

export function mapPlayState(state: string | null | undefined): SubscriptionStatus {
  switch (state) {
  case "SUBSCRIPTION_STATE_PENDING": return "pending";
  case "SUBSCRIPTION_STATE_ACTIVE": return "active";
  case "SUBSCRIPTION_STATE_IN_GRACE_PERIOD": return "in_grace_period";
  case "SUBSCRIPTION_STATE_ON_HOLD": return "on_hold";
  case "SUBSCRIPTION_STATE_PAUSED": return "paused";
  case "SUBSCRIPTION_STATE_CANCELED": return "canceled";
  default: return "expired"; // EXPIRED, PENDING_PURCHASE_CANCELED, UNSPECIFIED
  }
}

/**
 * Picks the line item for our product and normalizes the response.
 * Returns null if the purchase is not for `productId`.
 */
export function parsePlaySubscription(
  data: PlaySubscriptionV2,
  productId: string,
): ParsedPlaySubscription | null {
  const item = (data.lineItems || []).find((li) => li.productId === productId);
  if (!item) return null;
  const expiry = item.expiryTime ? new Date(item.expiryTime) : null;
  return {
    status: mapPlayState(data.subscriptionState),
    productId,
    basePlanId: item.offerDetails?.basePlanId || null,
    expiryTime: expiry && !isNaN(expiry.getTime()) ? expiry : null,
    autoRenewing: item.autoRenewingPlan?.autoRenewEnabled === true,
    acknowledged: data.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
    obfuscatedAccountId: data.externalAccountIdentifiers?.obfuscatedExternalAccountId || null,
    linkedPurchaseToken: data.linkedPurchaseToken || null,
    latestOrderId: data.latestOrderId || null,
    testPurchase: !!data.testPurchase,
  };
}

/** Purchases must be acknowledged within 3 days or Google refunds them. */
export const needsAcknowledge = (p: ParsedPlaySubscription): boolean =>
  !p.acknowledged && (p.status === "active" || p.status === "in_grace_period");

/** Real-time Developer Notification payload (base64 JSON in the Pub/Sub message). */
export interface RtdnMessage {
  version?: string;
  packageName?: string;
  eventTimeMillis?: string;
  subscriptionNotification?: {
    version?: string;
    notificationType?: number;
    purchaseToken?: string;
  };
  voidedPurchaseNotification?: {
    purchaseToken?: string;
    orderId?: string;
    productType?: number; // 1 = subscription, 2 = one-time
    refundType?: number;
  };
  testNotification?: {version?: string};
}

export const RTDN_SUBSCRIPTION_REVOKED = 12;
export const VOIDED_PRODUCT_TYPE_SUBSCRIPTION = 1;
