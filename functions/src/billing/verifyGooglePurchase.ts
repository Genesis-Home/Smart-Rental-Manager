import {HttpsError, onCall} from "firebase-functions/v2/https";
import {PLAY_PRODUCT_ID, REGION} from "../config";
import {syncGooglePlaySubscription} from "./syncGooglePlay";

interface VerifyRequest {
  purchaseToken?: unknown;
  productId?: unknown;
}

/**
 * Called by the app after a Google Play purchase or restore.
 * Verifies the token with Google, links it to the caller, acknowledges it and
 * returns the updated entitlement.
 */
export const verifyGooglePurchase = onCall({region: REGION}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");

  const {purchaseToken, productId} = (request.data ?? {}) as VerifyRequest;
  if (typeof purchaseToken !== "string" || purchaseToken.length < 10 ||
      purchaseToken.length > 4096) {
    throw new HttpsError("invalid-argument", "purchaseToken is required.");
  }
  if (productId !== undefined && productId !== PLAY_PRODUCT_ID.value()) {
    throw new HttpsError("invalid-argument", "Unknown productId.");
  }

  const result = await syncGooglePlaySubscription(purchaseToken, {callerUid: uid});
  return {status: result.status, entitlement: result.entitlement};
});
