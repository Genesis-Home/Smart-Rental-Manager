import {
  dayFromHuman,
  dayFromIsoPrefix,
  isActiveDay,
  parseBookingDays,
  todayIn,
} from "../src/bookings/dates";
import {BookingGuardInput, checkBookingWrite} from "../src/bookings/guard";

describe("booking dates", () => {
  test("parses app formats", () => {
    expect(dayFromIsoPrefix("2026-12-08 03:00 PM")).toBe("2026-12-08");
    expect(dayFromHuman("Dec 8, 2026")).toBe("2026-12-08");
    expect(dayFromHuman("Feb 30, 2026")).toBeNull();
    expect(dayFromIsoPrefix("not a date")).toBeNull();
  });

  test("prefers check-in / check-out, falls back to visitDates", () => {
    expect(parseBookingDays({
      checkInTime: "2026-12-08 03:00 PM",
      checkOutTime: "2026-12-12 11:00 AM",
      visitDates: "Jan 1, 2020 - Jan 2, 2020",
    })).toEqual({startDay: "2026-12-08", endDay: "2026-12-12"});

    expect(parseBookingDays({visitDates: "Dec 30, 2026 - Jan 2, 2027"}))
      .toEqual({startDay: "2026-12-30", endDay: "2027-01-02"});
  });

  test("rejects missing or reversed dates", () => {
    expect(parseBookingDays({})).toBeNull();
    expect(parseBookingDays({visitDates: "Dec 12, 2026 - Dec 8, 2026"})).toBeNull();
  });

  test("active = end day today or later", () => {
    expect(isActiveDay("2026-12-08", "2026-12-08")).toBe(true);
    expect(isActiveDay("2026-12-09", "2026-12-08")).toBe(true);
    expect(isActiveDay("2026-12-07", "2026-12-08")).toBe(false);
  });

  test("today depends on the timezone", () => {
    const lateUtc = new Date("2026-12-08T23:30:00Z");
    expect(todayIn("UTC", lateUtc)).toBe("2026-12-08");
    expect(todayIn("Europe/Athens", lateUtc)).toBe("2026-12-09");
  });
});

describe("booking guard", () => {
  const free = (over: Partial<BookingGuardInput> = {}): BookingGuardInput => ({
    premium: false,
    action: "create",
    selectedApartmentId: "apt1",
    targetApartmentId: "apt1",
    willBeActive: true,
    otherActiveBookings: 0,
    ...over,
  });

  test("trial / PRO: no limits", () => {
    expect(checkBookingWrite(free({
      premium: true, selectedApartmentId: null, targetApartmentId: "apt9", otherActiveBookings: 50,
    }))).toEqual({ok: true});
  });

  test("free: must select an apartment first", () => {
    expect(checkBookingWrite(free({selectedApartmentId: null})))
      .toEqual({ok: false, reason: "SELECT_APARTMENT"});
  });

  test("free: first active booking in the selected apartment is allowed", () => {
    expect(checkBookingWrite(free())).toEqual({ok: true});
  });

  test("free: second active booking is blocked", () => {
    expect(checkBookingWrite(free({otherActiveBookings: 1})))
      .toEqual({ok: false, reason: "ACTIVE_BOOKING_LIMIT"});
  });

  test("free: a past booking does not hit the active limit", () => {
    expect(checkBookingWrite(free({otherActiveBookings: 1, willBeActive: false})))
      .toEqual({ok: true});
  });

  test("free: other apartments are locked", () => {
    expect(checkBookingWrite(free({targetApartmentId: "apt2"})))
      .toEqual({ok: false, reason: "APARTMENT_LOCKED"});
  });

  test("free: editing the only active booking is allowed", () => {
    expect(checkBookingWrite(free({action: "update", currentApartmentId: "apt1"})))
      .toEqual({ok: true});
  });

  test("free: cannot move a booking from another apartment into the selected one", () => {
    expect(checkBookingWrite(free({action: "update", currentApartmentId: "apt2"})))
      .toEqual({ok: false, reason: "APARTMENT_LOCKED"});
  });

  test("free: delete only in the selected apartment", () => {
    expect(checkBookingWrite(free({action: "delete", otherActiveBookings: 5})))
      .toEqual({ok: true});
    expect(checkBookingWrite(free({
      action: "delete", targetApartmentId: "apt2", currentApartmentId: "apt2",
    }))).toEqual({ok: false, reason: "APARTMENT_LOCKED"});
  });
});
