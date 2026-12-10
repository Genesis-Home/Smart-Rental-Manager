import {logger} from "firebase-functions";
import {HttpsError, onCall} from "firebase-functions/v2/https";
import {getAuth} from "firebase-admin/auth";
import {REGION} from "../config";
import {deleteUserData, isRecentLogin} from "./accountDeletion";

/**
 * Deletes the caller's account and all of their data (Google Play account
 * deletion requirement). The app re-authenticates with the password first;
 * the ID token must show a sign-in within the last few minutes.
 */
export const deleteAccount = onCall({region: REGION, timeoutSeconds: 300}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "Sign in first.");
  }
  if (!isRecentLogin(request.auth?.token.auth_time, Date.now())) {
    throw new HttpsError("failed-precondition", "Please confirm your password again.", {
      reason: "REQUIRES_RECENT_LOGIN",
    });
  }

  const email = request.auth?.token.email;
  const summary = await deleteUserData(uid, email);

  try {
    await getAuth().deleteUser(uid);
  } catch (err) {
    if ((err as {code?: string}).code !== "auth/user-not-found") throw err;
  }

  logger.info("Account deleted", {uid, ...summary});
  return {deleted: true};
});
