import {logger} from "firebase-functions";
import {onDocumentDeleted} from "firebase-functions/v2/firestore";
import {FieldValue} from "firebase-admin/firestore";
import {db} from "../admin";
import {REGION} from "../config";
import {entitlementRef, schedulesCol} from "../paths";

/**
 * When an apartment is deleted, delete its bookings and their reminders
 * (clients cannot delete bookings directly), and clear it as the Free plan
 * selected apartment.
 */
export const onPropertyDeleted = onDocumentDeleted(
  {document: "properties/{propertyId}", region: REGION},
  async (event) => {
    const propertyId = event.params.propertyId;
    const owner: string | undefined = event.data?.get("createdBy");
    if (!owner) return;

    const bookings = await schedulesCol()
      .where("propertyId", "==", propertyId)
      .where("createdBy", "==", owner)
      .get();

    const writer = db.bulkWriter();
    for (const booking of bookings.docs) {
      writer.delete(booking.ref);
      const reminders = await db.collection("scheduledNotifications")
        .where("bookingId", "==", booking.id)
        .where("userId", "==", owner)
        .get();
      reminders.docs.forEach((r) => writer.delete(r.ref));
    }
    await writer.close();

    await db.runTransaction(async (tx) => {
      const ref = entitlementRef(owner);
      const ent = await tx.get(ref);
      if (ent.exists && ent.get("selectedApartmentId") === propertyId) {
        tx.update(ref, {selectedApartmentId: null, updatedAt: FieldValue.serverTimestamp()});
      }
    });

    logger.info("Apartment deleted: bookings removed", {
      propertyId, owner, bookings: bookings.size,
    });
  },
);
