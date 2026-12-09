import { useEffect } from "react";
import { useAppDispatch } from "../../store/hooks";
import { startPlanSync } from "./entitlementSync";
import { startBilling, stopBilling } from "./billing";

/**
 * Mount once inside the Redux Provider: keeps the entitlement in sync for the
 * signed-in user and connects Google Play Billing while someone is signed in
 * (so purchases completed while the app was closed get verified).
 */
const PlanSync = (): null => {
  const dispatch = useAppDispatch();
  useEffect(
    () =>
      startPlanSync(dispatch, {
        onSignedIn: () => {
          startBilling();
        },
        onSignedOut: () => {
          stopBilling();
        },
      }),
    [dispatch]
  );
  return null;
};

export default PlanSync;
