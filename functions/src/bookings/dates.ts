/**
 * Booking dates. The app stores human strings:
 *   checkInTime / checkOutTime: "YYYY-MM-DD hh:mm A"
 *   visitDates:                 "MMM D, YYYY - MMM D, YYYY"
 * We derive calendar days ("YYYY-MM-DD") from them and store
 * `startDate` / `endDate` Timestamps (UTC midnight of that calendar day).
 */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function isValidDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= last;
}

/** "2026-12-08 03:00 PM" -> "2026-12-08" */
export function dayFromIsoPrefix(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return isValidDay(y, mo, d) ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** "Dec 8, 2026" -> "2026-12-08" */
export function dayFromHuman(value: string): string | null {
  const m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase()];
  const day = Number(m[2]);
  const year = Number(m[3]);
  if (!month || !isValidDay(year, month, day)) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export interface BookingDateFields {
  visitDates?: unknown;
  checkInTime?: unknown;
  checkOutTime?: unknown;
}

/** Start / end calendar day of a booking, or null if they cannot be determined. */
export function parseBookingDays(
  b: BookingDateFields,
): {startDay: string; endDay: string} | null {
  let startDay = dayFromIsoPrefix(b.checkInTime);
  let endDay = dayFromIsoPrefix(b.checkOutTime);

  if ((!startDay || !endDay) && typeof b.visitDates === "string") {
    const [from, to] = b.visitDates.split(" - ");
    startDay = startDay || (from ? dayFromHuman(from) : null);
    endDay = endDay || (to ? dayFromHuman(to) : startDay);
  }
  if (!startDay || !endDay) return null;
  if (endDay < startDay) return null;
  return {startDay, endDay};
}

export const dayToDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

export const dateToDay = (date: Date): string => date.toISOString().slice(0, 10);

/** Today's calendar day in the given IANA timezone. */
export function todayIn(timeZone: string, now: Date): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

/**
 * Active booking = its end day is today or later. Cancelled bookings are
 * deleted by the app, so they never reach this check.
 */
export const isActiveDay = (endDay: string, today: string): boolean => endDay >= today;
