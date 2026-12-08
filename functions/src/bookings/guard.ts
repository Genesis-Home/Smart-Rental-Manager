import {FREE_MAX_ACTIVE_BOOKINGS} from "../entitlement/logic";

/** Reasons returned to the app (in HttpsError details) so it can show the right prompt. */
export type BookingDenyReason =
  | "SELECT_APARTMENT" // Free plan, no apartment chosen yet
  | "APARTMENT_LOCKED" // Free plan, booking is not in the selected apartment
  | "ACTIVE_BOOKING_LIMIT"; // Free plan, already has an active booking

export interface BookingGuardInput {
  premium: boolean;
  action: "create" | "update" | "delete";
  selectedApartmentId: string | null;
  /** Apartment of the booking after the write. */
  targetApartmentId: string;
  /** Apartment of the booking before the write (update / delete). */
  currentApartmentId?: string | null;
  /** Whether the booking is active after the write. */
  willBeActive: boolean;
  /** Active bookings of the user, not counting this one. */
  otherActiveBookings: number;
}

export type BookingGuardResult = {ok: true} | {ok: false; reason: BookingDenyReason};

export function checkBookingWrite(i: BookingGuardInput): BookingGuardResult {
  if (i.premium) return {ok: true};

  if (!i.selectedApartmentId) return {ok: false, reason: "SELECT_APARTMENT"};

  const touchesOtherApartment =
    i.targetApartmentId !== i.selectedApartmentId ||
    (i.currentApartmentId != null && i.currentApartmentId !== i.selectedApartmentId);
  if (touchesOtherApartment) return {ok: false, reason: "APARTMENT_LOCKED"};

  if (i.action === "delete") return {ok: true};

  if (i.willBeActive && i.otherActiveBookings >= FREE_MAX_ACTIVE_BOOKINGS) {
    return {ok: false, reason: "ACTIVE_BOOKING_LIMIT"};
  }
  return {ok: true};
}
