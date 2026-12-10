import * as functionsV1 from "firebase-functions/v1";
import {logger} from "firebase-functions";
import {REGION} from "../config";
import {Timestamp} from "firebase-admin/firestore";
import {ensureEntitlement} from "../entitlement/store";
import {emailKey} from "../hash";
import {trialHistoryRef} from "../paths";

/**
 * Starts the trial window for a new account: now, or, if an account with
 * the same email was deleted before, the original trial start (no second trial).
 */
async function trialStartFor(email: string | undefined, now: Date): Promise<Date> {
  if (!email) return now;
  const prev = await trialHistoryRef(emailKey(email)).get();
  const start = prev.get("trialStart") as Timestamp | undefined;
  return start ? start.toDate() : now;
}

/**
 * Starts the 6-month free trial (full PRO access, no card) for every new account.
 * Auth onCreate triggers only exist in the 1st-gen API, so this one stays v1.
 */
export const onUserCreated = functionsV1
  .region(REGION)
  .auth.user()
  .onCreate(async (user) => {
    const now = new Date();
    const trialStart = await trialStartFor(user.email, now);
    const created = await ensureEntitlement(user.uid, trialStart);
    logger.info("Trial entitlement", {
      uid: user.uid, created, returningEmail: trialStart.getTime() !== now.getTime(),
    });
  });
