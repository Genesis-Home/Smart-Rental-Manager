import {logger} from "firebase-functions";
import {CallableRequest, HttpsError, onCall} from "firebase-functions/v2/https";
import {
  DocumentData,
  FieldValue,
  Timestamp,
  Transaction,
} from "firebase-admin/firestore";
import {db} from "../admin";
import {APP_TIMEZONE, REGION} from "../config";
import {EntitlementDoc, entitlementHasPremium} from "../entitlement/store";
import {entitlementRef, propertiesCol, schedulesCol} from "../paths";
import {dateToDay, dayToDate, isActiveDay, parseBookingDays, todayIn} from "./dates";
import {BookingDenyReason, checkBookingWrite} from "./guard";
import {pickBookingFields} from "./fields";

/**
 * Booking writes go through these callables (clients cannot write
 * `schedules` directly, see firestore.rules) so the Free plan limits are
 * enforced atomically:
 *   - only in the selected apartment
 *   - at most 1 active booking (end day >= today) in total
 * Trial / PRO / admin users are not limited.
 */

const DENY_MESSAGES: Record<BookingDenyReason, string> = {
  SELECT_APARTMENT: "Choose your Free plan apartment first.",
  APARTMENT_LOCKED: "This apartment is locked on the Free plan. Upgrade to PRO.",
  ACTIVE_BOOKING_LIMIT: "The Free plan allows 1 active booking. Upgrade to PRO.",
};

function deny(reason: BookingDenyReason): never {
  throw new HttpsError("permission-denied", DENY_MESSAGES[reason], {reason});
}

function requireUid(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  return uid;
}

/** End calendar day of a stored booking (new docs have endDate, legacy ones are parsed). */
export function storedEndDay(data: DocumentData): string | null {
  const end = data.endDate;
  if (end instanceof Timestamp) return dateToDay(end.toDate());
  return parseBookingDays(data)?.endDay ?? null;
}

interface PlanContext {
  premium: boolean;
  selectedApartmentId: string | null;
  today: string;
}

async function loadPlanContext(
  tx: Transaction,
  request: CallableRequest,
  uid: string,
): Promise<PlanContext> {
  const now = new Date();
  const ent = (await tx.get(entitlementRef(uid))).data() as Partial<EntitlementDoc> | undefined;
  const isAdmin = request.auth?.token?.admin === true;
  return {
    premium: isAdmin || entitlementHasPremium(ent, now),
    selectedApartmentId: ent?.selectedApartmentId ?? null,
    today: todayIn(APP_TIMEZONE.value(), now),
  };
}

/** Active bookings of the user, excluding `excludeId`. Read inside the transaction. */
async function countOtherActive(
  tx: Transaction,
  uid: string,
  today: string,
  excludeId?: string,
): Promise<number> {
  const snap = await tx.get(schedulesCol().where("createdBy", "==", uid));
  let count = 0;
  for (const doc of snap.docs) {
    if (doc.id === excludeId) continue;
    const endDay = storedEndDay(doc.data());
    if (endDay && isActiveDay(endDay, today)) count++;
  }
  return count;
}

async function requireOwnedApartment(tx: Transaction, uid: string, apartmentId: unknown) {
  if (typeof apartmentId !== "string" || !apartmentId) {
    throw new HttpsError("invalid-argument", "propertyId is required.");
  }
  const apt = await tx.get(propertiesCol().doc(apartmentId));
  if (!apt.exists || apt.get("createdBy") !== uid) {
    throw new HttpsError("not-found", "Apartment not found.");
  }
  return apt;
}

function requireDays(fields: Record<string, unknown>) {
  const days = parseBookingDays(fields);
  if (!days) throw new HttpsError("invalid-argument", "Invalid booking dates.");
  return days;
}

/** createBooking({booking}) -> {id} */
export const createBooking = onCall({region: REGION}, async (request) => {
  const uid = requireUid(request);
  const fields = pickBookingFields(request.data?.booking);
  const days = requireDays(fields);

  const ref = schedulesCol().doc();
  await db.runTransaction(async (tx) => {
    const ctx = await loadPlanContext(tx, request, uid);
    await requireOwnedApartment(tx, uid, fields.propertyId);
    const otherActive = ctx.premium ? 0 : await countOtherActive(tx, uid, ctx.today);

    const check = checkBookingWrite({
      premium: ctx.premium,
      action: "create",
      selectedApartmentId: ctx.selectedApartmentId,
      targetApartmentId: fields.propertyId as string,
      willBeActive: isActiveDay(days.endDay, ctx.today),
      otherActiveBookings: otherActive,
    });
    if (!check.ok) deny(check.reason);

    tx.set(ref, {
      ...fields,
      id: ref.id,
      createdBy: uid,
      startDate: Timestamp.fromDate(dayToDate(days.startDay)),
      endDate: Timestamp.fromDate(dayToDate(days.endDay)),
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  logger.info("Booking created", {uid, bookingId: ref.id});
  return {id: ref.id};
});

/** updateBooking({id, changes}) -> {id} */
export const updateBooking = onCall({region: REGION}, async (request) => {
  const uid = requireUid(request);
  const id = request.data?.id;
  if (typeof id !== "string" || !id) throw new HttpsError("invalid-argument", "id is required.");
  const changes = pickBookingFields(request.data?.changes);

  await db.runTransaction(async (tx) => {
    const ctx = await loadPlanContext(tx, request, uid);
    const ref = schedulesCol().doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("createdBy") !== uid) {
      throw new HttpsError("not-found", "Booking not found.");
    }
    const current = snap.data() as DocumentData;
    const merged = {...current, ...changes};
    const days = requireDays(merged);

    if (changes.propertyId !== undefined && changes.propertyId !== current.propertyId) {
      await requireOwnedApartment(tx, uid, changes.propertyId);
    }
    const otherActive = ctx.premium ? 0 : await countOtherActive(tx, uid, ctx.today, id);

    const check = checkBookingWrite({
      premium: ctx.premium,
      action: "update",
      selectedApartmentId: ctx.selectedApartmentId,
      targetApartmentId: merged.propertyId,
      currentApartmentId: current.propertyId ?? null,
      willBeActive: isActiveDay(days.endDay, ctx.today),
      otherActiveBookings: otherActive,
    });
    if (!check.ok) deny(check.reason);

    tx.update(ref, {
      ...changes,
      startDate: Timestamp.fromDate(dayToDate(days.startDay)),
      endDate: Timestamp.fromDate(dayToDate(days.endDay)),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return {id};
});

/**
 * deleteBooking({id}) -> {id, propertyId, revenue}
 * Keeps the existing behaviour: the apartment's revenue is reduced by the
 * booking's agreedPrice (never below 0). Also removes its scheduled reminders.
 */
export const deleteBooking = onCall({region: REGION}, async (request) => {
  const uid = requireUid(request);
  const id = request.data?.id;
  if (typeof id !== "string" || !id) throw new HttpsError("invalid-argument", "id is required.");

  const result = await db.runTransaction(async (tx) => {
    const ctx = await loadPlanContext(tx, request, uid);
    const ref = schedulesCol().doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("createdBy") !== uid) {
      throw new HttpsError("not-found", "Booking not found.");
    }
    const propertyId: string | null = snap.get("propertyId") ?? null;

    const check = checkBookingWrite({
      premium: ctx.premium,
      action: "delete",
      selectedApartmentId: ctx.selectedApartmentId,
      targetApartmentId: propertyId ?? "",
      currentApartmentId: propertyId,
      willBeActive: false,
      otherActiveBookings: 0,
    });
    if (!check.ok) deny(check.reason);

    let revenue: number | null = null;
    if (propertyId) {
      const propRef = propertiesCol().doc(propertyId);
      const prop = await tx.get(propRef);
      if (prop.exists) {
        const agreedPrice = parseFloat(snap.get("agreedPrice") || "0") || 0;
        const currentRevenue = parseFloat(prop.get("revenue") || "0") || 0;
        revenue = Math.max(0, currentRevenue - agreedPrice);
        tx.update(propRef, {revenue});
      }
    }
    tx.delete(ref);
    return {id, propertyId, revenue};
  });

  await deleteScheduledNotifications(uid, id);
  return result;
});

export async function deleteScheduledNotifications(uid: string, bookingId: string) {
  const snap = await db.collection("scheduledNotifications")
    .where("bookingId", "==", bookingId)
    .where("userId", "==", uid)
    .get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
