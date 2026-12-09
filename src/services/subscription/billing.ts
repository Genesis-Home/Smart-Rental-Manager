import { Linking, Platform } from "react-native";
import DeviceInfo from "react-native-device-info";
import {
  deepLinkToSubscriptions,
  endConnection,
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type ProductSubscription,
  type ProductSubscriptionAndroid,
  type ProductSubscriptionAndroidOfferDetails,
  type Purchase,
  type PurchaseError,
} from "react-native-iap";
import { Entitlement } from "../../types/types";
import { PRO_BASE_PLAN_IDS, PRO_PRODUCT_ID } from "./config";
import { callFunction, callableErrorCode } from "./functionsClient";
import { periodMonths } from "./plan";

/**
 * Google Play Billing for the PRO subscription.
 * - Prices always come from Google Play (localized), never from the app.
 * - Every purchase is verified server-side (verifyGooglePurchase), which also
 *   acknowledges it and updates the entitlement. The UI unlocks from the
 *   entitlement listener, not from the purchase result.
 */

export interface ProPlanOption {
  basePlanId: string;
  offerToken: string;
  formattedPrice: string;
  priceMicros: number;
  currency: string;
  billingPeriod: string; // ISO-8601, e.g. "P3M"
  months: number | null;
}

export type PurchaseStatus =
  | { state: "idle" }
  | { state: "purchasing" }
  | { state: "pending" } // e.g. cash payment not completed yet
  | { state: "verifying" }
  | { state: "success"; entitlement: Entitlement | null }
  | { state: "cancelled" }
  | { state: "error"; code: string; message?: string };

type StatusListener = (status: PurchaseStatus) => void;

const statusListeners = new Set<StatusListener>();
let connected = false;
let connecting: Promise<boolean> | null = null;
let purchaseSub: { remove: () => void } | null = null;
let errorSub: { remove: () => void } | null = null;
const verifying = new Set<string>();

export const isBillingSupported = (): boolean => Platform.OS === "android";

function emit(status: PurchaseStatus) {
  statusListeners.forEach((listener) => listener(status));
}

/** Subscribe to purchase flow updates (Subscription screen). */
export function onPurchaseStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

/** Server-side verification + acknowledgement. */
export async function verifyPurchaseToken(purchaseToken: string): Promise<Entitlement | null> {
  const result = await callFunction<{ status: string; entitlement: Entitlement | null }>(
    "verifyGooglePurchase",
    { purchaseToken, productId: PRO_PRODUCT_ID }
  );
  return result?.entitlement ?? null;
}

async function handlePurchase(purchase: Purchase) {
  if (purchase.productId !== PRO_PRODUCT_ID) return;
  const token = purchase.purchaseToken;
  if (!token) return;

  if (purchase.purchaseState === "pending") {
    emit({ state: "pending" });
    return;
  }
  if (purchase.purchaseState !== "purchased" || verifying.has(token)) return;

  verifying.add(token);
  emit({ state: "verifying" });
  try {
    const entitlement = await verifyPurchaseToken(token);
    try {
      // The server already acknowledged it; this clears it on the device too.
      await finishTransaction({ purchase, isConsumable: false });
    } catch {
      // already acknowledged — not an error
    }
    emit({ state: "success", entitlement });
  } catch (error: any) {
    emit({ state: "error", code: callableErrorCode(error) || "verify-failed", message: error?.message });
  } finally {
    verifying.delete(token);
  }
}

function handlePurchaseError(error: PurchaseError) {
  if (error.code === ErrorCode.UserCancelled) {
    emit({ state: "cancelled" });
  } else if (error.code === ErrorCode.Pending) {
    emit({ state: "pending" });
  } else {
    emit({ state: "error", code: String(error.code), message: error.message });
  }
}

/** Connects to Google Play and installs the purchase listeners (once per sign-in). */
export async function startBilling(): Promise<boolean> {
  if (!isBillingSupported()) return false;
  if (connected) return true;
  if (connecting) return connecting;

  connecting = (async () => {
    try {
      await initConnection();
      purchaseSub = purchaseUpdatedListener((purchase) => {
        handlePurchase(purchase).catch((e) => console.warn("handlePurchase", e));
      });
      errorSub = purchaseErrorListener(handlePurchaseError);
      connected = true;
      // Purchases finished while the app was closed / offline.
      reconcileUnacknowledged().catch((e) => console.warn("reconcile", e));
      return true;
    } catch (error) {
      console.warn("Billing init failed:", error);
      return false;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

export async function stopBilling() {
  purchaseSub?.remove();
  errorSub?.remove();
  purchaseSub = null;
  errorSub = null;
  if (connected) {
    connected = false;
    try {
      await endConnection();
    } catch {
      // ignore
    }
  }
}

async function reconcileUnacknowledged() {
  const purchases = await getAvailablePurchases();
  for (const p of purchases) {
    const android = p as Purchase & { isAcknowledgedAndroid?: boolean | null };
    if (p.productId === PRO_PRODUCT_ID && p.purchaseState === "purchased" &&
        android.isAcknowledgedAndroid === false) {
      await handlePurchase(p);
    }
  }
}

function recurringPhase(offer: ProductSubscriptionAndroidOfferDetails) {
  const phases = offer.pricingPhases?.pricingPhaseList ?? [];
  // recurrenceMode 1 = INFINITE_RECURRING (the regular price)
  return phases.find((p) => p.recurrenceMode === 1) ?? phases[phases.length - 1];
}

/** Loads the 4 PRO base plans with their localized prices from Google Play. */
export async function loadProPlans(): Promise<ProPlanOption[]> {
  if (!(await startBilling())) return [];
  const products = (await fetchProducts({ skus: [PRO_PRODUCT_ID], type: "subs" })) as
    | ProductSubscription[]
    | null;
  const product = (products ?? []).find((p) => p.id === PRO_PRODUCT_ID) as
    | ProductSubscriptionAndroid
    | undefined;
  if (!product) return [];

  const options: ProPlanOption[] = [];
  for (const basePlanId of PRO_BASE_PLAN_IDS) {
    const offers = (product.subscriptionOfferDetailsAndroid ?? []).filter(
      (o) => o.basePlanId === basePlanId && !!o.offerToken
    );
    // We use no Play offers (the trial is ours): prefer the plain base-plan offer.
    const offer = offers.find((o) => !o.offerId) ?? offers[0];
    if (!offer) continue;
    const phase = recurringPhase(offer);
    if (!phase) continue;
    options.push({
      basePlanId,
      offerToken: offer.offerToken,
      formattedPrice: phase.formattedPrice,
      priceMicros: Number(phase.priceAmountMicros) || 0,
      currency: phase.priceCurrencyCode,
      billingPeriod: phase.billingPeriod,
      months: periodMonths(phase.billingPeriod),
    });
  }
  return options;
}

/**
 * Starts the Google Play purchase sheet for a base plan.
 * The outcome arrives through onPurchaseStatus.
 */
export async function buyProPlan(plan: ProPlanOption, accountHash: string): Promise<void> {
  if (!(await startBilling())) {
    emit({ state: "error", code: "billing-unavailable" });
    return;
  }
  emit({ state: "purchasing" });
  try {
    await requestPurchase({
      type: "subs",
      request: {
        android: {
          skus: [PRO_PRODUCT_ID],
          subscriptionOffers: [{ sku: PRO_PRODUCT_ID, offerToken: plan.offerToken }],
          // sha256(uid): lets the server tie the purchase to this account
          obfuscatedAccountIdAndroid: accountHash,
        },
      },
    });
  } catch (error: any) {
    handlePurchaseError(error as PurchaseError);
  }
}

/**
 * Restore: re-verifies every PRO purchase Google Play has for the signed-in
 * Google account. Returns how many were linked to this user.
 */
export async function restorePurchases(): Promise<{ restored: number; foreign: number }> {
  if (!(await startBilling())) return { restored: 0, foreign: 0 };
  const purchases = await getAvailablePurchases();
  let restored = 0;
  let foreign = 0;
  for (const p of purchases) {
    if (p.productId !== PRO_PRODUCT_ID || !p.purchaseToken) continue;
    try {
      await verifyPurchaseToken(p.purchaseToken);
      restored++;
    } catch (error: any) {
      const code = callableErrorCode(error);
      if (code === "permission-denied" || code === "already-exists") foreign++;
      else throw error;
    }
  }
  return { restored, foreign };
}

/** Opens Google Play's subscription management page for PRO. */
export async function openManageSubscription(): Promise<void> {
  const packageName = DeviceInfo.getBundleId();
  try {
    await deepLinkToSubscriptions({ skuAndroid: PRO_PRODUCT_ID, packageNameAndroid: packageName });
  } catch {
    await Linking.openURL(
      `https://play.google.com/store/account/subscriptions?sku=${PRO_PRODUCT_ID}&package=${packageName}`
    );
  }
}
