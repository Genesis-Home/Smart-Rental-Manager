import auth from "@react-native-firebase/auth";
import firestore from "@react-native-firebase/firestore";
import { Entitlement } from "../../types/types";
import { callFunction } from "./functionsClient";

const toMillis = (value: any): number | null =>
  value && typeof value.toMillis === "function" ? value.toMillis() : null;

export function entitlementFromFirestore(data: any): Entitlement {
  return {
    plan: data?.plan ?? "free",
    trialStart: toMillis(data?.trialStart),
    trialEnd: toMillis(data?.trialEnd),
    proExpiry: toMillis(data?.proExpiry),
    proStatus: data?.proStatus ?? null,
    basePlanId: data?.basePlanId ?? null,
    platform: data?.platform ?? null,
    autoRenewing: data?.autoRenewing ?? null,
    selectedApartmentId: data?.selectedApartmentId ?? null,
    accountHash: data?.accountHash ?? null,
  };
}

/**
 * Keeps the Redux entitlement in sync with users/{uid}/private/entitlement
 * (real-time listener) for whoever is signed in. This doc is the single
 * source of truth for unlocking the UI.
 *
 * `onSignedIn` / `onSignedOut` let the caller start / stop per-user services
 * (Google Play Billing).
 */
export function startPlanSync(
  dispatch: (action: { type: string; payload?: any }) => void,
  hooks: { onSignedIn?: (uid: string) => void; onSignedOut?: () => void } = {}
): () => void {
  let unsubscribeDoc: (() => void) | null = null;
  let currentUid: string | null = null;
  let initRequestedFor: string | null = null;

  const unsubscribeAuth = auth().onAuthStateChanged((user: any) => {
    if (user?.uid === currentUid) return;
    unsubscribeDoc?.();
    unsubscribeDoc = null;

    if (!user) {
      if (currentUid) hooks.onSignedOut?.();
      currentUid = null;
      dispatch({ type: "CLEAR_ENTITLEMENT" });
      return;
    }

    if (currentUid) hooks.onSignedOut?.();
    currentUid = user.uid;
    dispatch({ type: "CLEAR_ENTITLEMENT" });

    // Admin custom claim (set by the migration script). Force-refresh so a newly set claim applies.
    user
      .getIdTokenResult(true)
      .then((token: any) => dispatch({ type: "SET_IS_ADMIN", payload: token.claims?.admin === true }))
      .catch(() => dispatch({ type: "SET_IS_ADMIN", payload: false }));

    unsubscribeDoc = firestore()
      .collection("users")
      .doc(user.uid)
      .collection("private")
      .doc("entitlement")
      .onSnapshot(
        (snap: any) => {
          if (snap?.exists) {
            dispatch({ type: "SET_ENTITLEMENT", payload: entitlementFromFirestore(snap.data()) });
            return;
          }
          // Missing right after sign-up (until onUserCreated runs) and for accounts
          // created before plans existed: ask the server to start the trial now.
          // Stay "not loaded" meanwhile; the listener picks up the new doc.
          if (initRequestedFor !== user.uid) {
            initRequestedFor = user.uid;
            callFunction("initEntitlement", {}).catch((error) =>
              console.warn("initEntitlement failed:", error)
            );
          }
        },
        (error: Error) => console.warn("Entitlement listener error:", error)
      );

    hooks.onSignedIn?.(user.uid);
  });

  return () => {
    unsubscribeDoc?.();
    unsubscribeAuth();
  };
}
