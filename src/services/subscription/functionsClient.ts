import firebase from "@react-native-firebase/app";
import "@react-native-firebase/functions";
import { UpgradeReason } from "../../types/types";
import { FUNCTIONS_REGION } from "./config";

/** Thrown when a Cloud Function rejects a write because of the user's plan. */
export class PlanLimitError extends Error {
  reason: UpgradeReason;
  constructor(reason: UpgradeReason, message?: string) {
    super(message || reason);
    this.name = "PlanLimitError";
    this.reason = reason;
  }
}

const PLAN_REASONS: UpgradeReason[] = [
  "APARTMENT_LOCKED",
  "ACTIVE_BOOKING_LIMIT",
  "SELECT_APARTMENT",
];

/** Normalized error code of a callable error ("permission-denied", "unavailable", ...). */
export function callableErrorCode(error: any): string {
  const code = String(error?.code ?? "");
  return code.startsWith("functions/") ? code.slice("functions/".length) : code;
}

/** Calls an HTTPS callable function; plan-limit rejections become PlanLimitError. */
export async function callFunction<T = any>(name: string, data: object): Promise<T> {
  try {
    const result = await firebase
      .app()
      .functions(FUNCTIONS_REGION)
      .httpsCallable(name)(data);
    return result.data as T;
  } catch (error: any) {
    const reason = error?.details?.reason;
    if (callableErrorCode(error) === "permission-denied" && PLAN_REASONS.includes(reason)) {
      throw new PlanLimitError(reason, error?.message);
    }
    throw error;
  }
}
