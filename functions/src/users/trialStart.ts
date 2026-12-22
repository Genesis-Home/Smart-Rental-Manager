import {Timestamp} from "firebase-admin/firestore";
import {emailKey} from "../hash";
import {trialHistoryRef} from "../paths";

/**
 * Start of the trial window for an account getting its first entitlement:
 * now, or, if an account with the same email was deleted before, the
 * original trial start (no second trial).
 */
export async function trialStartFor(email: string | undefined, now: Date): Promise<Date> {
  if (!email) return now;
  const prev = await trialHistoryRef(emailKey(email)).get();
  const start = prev.get("trialStart") as Timestamp | undefined;
  return start ? start.toDate() : now;
}
