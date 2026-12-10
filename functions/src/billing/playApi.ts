// eslint-disable-next-line camelcase
import {androidpublisher, androidpublisher_v3 as v3, auth} from "@googleapis/androidpublisher";
import {PLAY_PACKAGE_NAME} from "../config";
import {PlaySubscriptionV2} from "./playMapping";

/**
 * Google Play Developer API client. Authenticates with Application Default
 * Credentials = the Cloud Functions runtime service account, which must be
 * invited in Play Console (Users and permissions) with access to
 * "View financial data" and "Manage orders and subscriptions".
 */
let client: v3.Androidpublisher | null = null;

function api(): v3.Androidpublisher {
  if (!client) {
    const googleAuth = new auth.GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/androidpublisher"],
    });
    client = androidpublisher({version: "v3", auth: googleAuth});
  }
  return client;
}

export async function getPlaySubscription(purchaseToken: string): Promise<PlaySubscriptionV2> {
  const res = await api().purchases.subscriptionsv2.get({
    packageName: PLAY_PACKAGE_NAME.value(),
    token: purchaseToken,
  });
  return res.data as PlaySubscriptionV2;
}

export async function acknowledgePlaySubscription(
  productId: string,
  purchaseToken: string,
): Promise<void> {
  await api().purchases.subscriptions.acknowledge({
    packageName: PLAY_PACKAGE_NAME.value(),
    subscriptionId: productId,
    token: purchaseToken,
    requestBody: {},
  });
}

/** Turns off auto-renew. The user keeps access until the end of the paid period. */
export async function cancelPlaySubscription(
  productId: string,
  purchaseToken: string,
): Promise<void> {
  await api().purchases.subscriptions.cancel({
    packageName: PLAY_PACKAGE_NAME.value(),
    subscriptionId: productId,
    token: purchaseToken,
  });
}

/** HTTP status of a googleapis error, if any. */
export function googleErrorStatus(err: unknown): number | null {
  const e = err as {code?: unknown; response?: {status?: unknown}};
  if (typeof e?.response?.status === "number") return e.response.status;
  if (typeof e?.code === "number") return e.code;
  return null;
}
