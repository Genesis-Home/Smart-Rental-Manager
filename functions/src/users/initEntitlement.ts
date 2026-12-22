import {logger} from "firebase-functions";
import {HttpsError, onCall} from "firebase-functions/v2/https";
import {REGION} from "../config";
import {ensureEntitlement} from "../entitlement/store";
import {trialStartFor} from "./trialStart";

/**
 * Accounts created before the plans release have no entitlement. The app
 * calls this when it finds none, so their 6-month trial starts on the day
 * they first sign in to the new version. Idempotent: an existing
 * entitlement is never changed.
 */
export const initEntitlement = onCall({region: REGION}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");

  const now = new Date();
  const email = request.auth?.token?.email as string | undefined;
  const trialStart = await trialStartFor(email, now);
  const created = await ensureEntitlement(uid, trialStart);
  if (created) {
    logger.info("Trial started on first sign-in", {
      uid, returningEmail: trialStart.getTime() !== now.getTime(),
    });
  }
  return {created};
});
