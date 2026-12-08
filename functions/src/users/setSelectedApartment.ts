import {HttpsError, onCall} from "firebase-functions/v2/https";
import {FieldValue} from "firebase-admin/firestore";
import {REGION} from "../config";
import {EntitlementDoc, toDto} from "../entitlement/store";
import {db} from "../admin";
import {entitlementRef, propertiesCol} from "../paths";

/**
 * Free plan: the one apartment in which the user can still create / edit
 * bookings. Can be changed freely. Allowed on any plan so the choice is
 * ready when the trial / PRO ends.
 */
export const setSelectedApartment = onCall({region: REGION}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");

  const apartmentId = (request.data ?? {}).apartmentId;
  if (typeof apartmentId !== "string" || !apartmentId || apartmentId.length > 200) {
    throw new HttpsError("invalid-argument", "apartmentId is required.");
  }

  return db.runTransaction(async (tx) => {
    const ref = entitlementRef(uid);
    const [apt, ent] = await Promise.all([
      tx.get(propertiesCol().doc(apartmentId)),
      tx.get(ref),
    ]);
    if (!apt.exists || apt.get("createdBy") !== uid) {
      throw new HttpsError("not-found", "Apartment not found.");
    }
    if (!ent.exists) {
      throw new HttpsError("failed-precondition", "Account is not initialized yet.");
    }
    const update = {
      selectedApartmentId: apartmentId,
      selectedApartmentChangedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.update(ref, update);
    return {
      entitlement: toDto({
        ...(ent.data() as Partial<EntitlementDoc>),
        selectedApartmentId: apartmentId,
      }),
    };
  });
});
