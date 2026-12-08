import * as functionsV1 from "firebase-functions/v1";
import {logger} from "firebase-functions";
import {REGION} from "../config";
import {ensureEntitlement} from "../entitlement/store";

/**
 * Starts the 6-month free trial (full PRO access, no card) for every new account.
 * Auth onCreate triggers only exist in the 1st-gen API, so this one stays v1.
 */
export const onUserCreated = functionsV1
  .region(REGION)
  .auth.user()
  .onCreate(async (user) => {
    const created = await ensureEntitlement(user.uid, new Date());
    logger.info("Trial entitlement", {uid: user.uid, created});
  });
