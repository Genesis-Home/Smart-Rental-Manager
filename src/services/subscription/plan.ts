import moment from "moment";
import { Entitlement, Plan } from "../../types/types";
import { FREE_MAX_ACTIVE_BOOKINGS } from "./config";

/**
 * Client-side view of the plan, used ONLY to decide what the UI shows.
 * The real enforcement is server-side (Firestore Rules + Cloud Functions),
 * which use the same timestamp logic.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function effectivePlan(ent: Entitlement | null, now: number = Date.now()): Plan {
  if (!ent) return "free";
  if (ent.proExpiry && ent.proExpiry > now) return "pro";
  if (ent.trialEnd && ent.trialEnd > now) return "trial";
  return "free";
}

export function hasPremium(
  ent: Entitlement | null,
  isAdmin = false,
  now: number = Date.now()
): boolean {
  return isAdmin || effectivePlan(ent, now) !== "free";
}

/** Whole days left in the trial (rounded up), 0 when over. */
export function trialDaysLeft(ent: Entitlement | null, now: number = Date.now()): number {
  if (!ent?.trialEnd || ent.trialEnd <= now) return 0;
  return Math.ceil((ent.trialEnd - now) / DAY_MS);
}

/** Can the user create / edit / delete bookings in this apartment? */
export function canWriteBookingsIn(
  ent: Entitlement | null,
  apartmentId: string | null | undefined,
  isAdmin = false,
  now: number = Date.now()
): boolean {
  if (hasPremium(ent, isAdmin, now)) return true;
  return !!apartmentId && ent?.selectedApartmentId === apartmentId;
}

/** "YYYY-MM-DD" of a booking's last day, from checkOutTime ("YYYY-MM-DD hh:mm A") or visitDates. */
export function bookingEndDay(booking: any): string | null {
  const out = typeof booking?.checkOutTime === "string" ? booking.checkOutTime.trim() : "";
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(out);
  if (iso) return iso[1];
  if (booking?.endDate?.toDate) {
    return booking.endDate.toDate().toISOString().slice(0, 10);
  }
  if (typeof booking?.visitDates === "string") {
    const parts = booking.visitDates.split(" - ");
    // Strict, locale-independent parse (Hermes' Date cannot parse "MMM D, YYYY").
    const d = moment(parts[1] ?? parts[0], "MMM D, YYYY", "en", true);
    if (d.isValid()) return d.format("YYYY-MM-DD");
  }
  return null;
}

/** Local calendar day "YYYY-MM-DD". */
export function localDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Active = end day today or later (cancelled bookings are deleted). */
export function countActiveBookings(bookings: any[], today: string = localDay()): number {
  return bookings.filter((b) => {
    const end = bookingEndDay(b);
    return !!end && end >= today;
  }).length;
}

/** Free plan: has the user reached the active-booking limit? */
export function reachedFreeBookingLimit(
  ent: Entitlement | null,
  bookings: any[],
  isAdmin = false,
  now: number = Date.now()
): boolean {
  if (hasPremium(ent, isAdmin, now)) return false;
  return countActiveBookings(bookings, localDay(new Date(now))) >= FREE_MAX_ACTIVE_BOOKINGS;
}

/** Number of months in an ISO-8601 billing period such as "P1M", "P3M", "P1Y". */
export function periodMonths(isoPeriod: string | null | undefined): number | null {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/.exec(isoPeriod ?? "");
  if (!m) return null;
  const months = Number(m[1] ?? 0) * 12 + Number(m[2] ?? 0);
  return months > 0 ? months : null;
}

/**
 * Savings of a plan vs paying the 1-month plan every month, from the real
 * Google Play prices. Returns a whole percentage, or null if not meaningful.
 */
export function savingsPercent(
  planPriceMicros: number,
  planMonths: number,
  monthlyPriceMicros: number
): number | null {
  if (!planPriceMicros || !planMonths || !monthlyPriceMicros || planMonths <= 1) return null;
  const full = monthlyPriceMicros * planMonths;
  const pct = Math.round((1 - planPriceMicros / full) * 100);
  return pct > 0 ? pct : null;
}
