import {
  bookingEndDay,
  canWriteBookingsIn,
  countActiveBookings,
  effectivePlan,
  hasPremium,
  periodMonths,
  reachedFreeBookingLimit,
  savingsPercent,
  trialDaysLeft,
} from '../src/services/subscription/plan';
import { Entitlement } from '../src/types/types';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 8, 12);

const ent = (over: Partial<Entitlement> = {}): Entitlement => ({
  plan: 'free',
  trialStart: now - 200 * DAY,
  trialEnd: now - DAY,
  proExpiry: null,
  proStatus: null,
  basePlanId: null,
  platform: null,
  autoRenewing: null,
  selectedApartmentId: 'apt1',
  accountHash: 'h',
  ...over,
});

describe('effective plan (mirrors the server)', () => {
  it('trial active', () => {
    const e = ent({ trialEnd: now + 10 * DAY });
    expect(effectivePlan(e, now)).toBe('trial');
    expect(hasPremium(e, false, now)).toBe(true);
    expect(trialDaysLeft(e, now)).toBe(10);
  });

  it('trial ended -> free, even if the label still says trial', () => {
    const e = ent({ plan: 'trial', trialEnd: now - 1 });
    expect(effectivePlan(e, now)).toBe('free');
    expect(trialDaysLeft(e, now)).toBe(0);
  });

  it('PRO active / expired', () => {
    expect(effectivePlan(ent({ proExpiry: now + DAY }), now)).toBe('pro');
    expect(effectivePlan(ent({ plan: 'pro', proExpiry: now - 1 }), now)).toBe('free');
  });

  it('admin is never limited', () => {
    expect(hasPremium(ent(), true, now)).toBe(true);
  });

  it('no entitlement -> free', () => {
    expect(effectivePlan(null, now)).toBe('free');
  });
});

describe('free plan booking rules', () => {
  it('only the selected apartment is writable', () => {
    expect(canWriteBookingsIn(ent(), 'apt1', false, now)).toBe(true);
    expect(canWriteBookingsIn(ent(), 'apt2', false, now)).toBe(false);
    expect(canWriteBookingsIn(ent({ selectedApartmentId: null }), 'apt1', false, now)).toBe(false);
    expect(canWriteBookingsIn(ent({ proExpiry: now + DAY }), 'apt2', false, now)).toBe(true);
  });

  it('active booking = end day today or later', () => {
    const bookings = [
      { checkOutTime: '2026-12-08 11:00 AM' }, // today
      { checkOutTime: '2026-12-20 11:00 AM' }, // future
      { checkOutTime: '2026-12-01 11:00 AM' }, // past
      { visitDates: 'Dec 30, 2026 - Jan 2, 2027' }, // legacy format
    ];
    expect(countActiveBookings(bookings, '2026-12-08')).toBe(3);
  });

  it('1 active booking limit on the free plan only', () => {
    const one = [{ checkOutTime: '2099-01-01 11:00 AM' }];
    expect(reachedFreeBookingLimit(ent(), [], false, now)).toBe(false);
    expect(reachedFreeBookingLimit(ent(), one, false, now)).toBe(true);
    expect(reachedFreeBookingLimit(ent({ trialEnd: now + DAY }), one, false, now)).toBe(false);
  });

  it('parses booking end days', () => {
    expect(bookingEndDay({ checkOutTime: '2026-12-12 11:00 AM' })).toBe('2026-12-12');
    expect(bookingEndDay({ visitDates: 'Dec 8, 2026 - Dec 12, 2026' })).toBe('2026-12-12');
    expect(bookingEndDay({})).toBeNull();
  });
});

describe('plan prices (from Google Play, never hardcoded)', () => {
  it('billing periods', () => {
    expect(periodMonths('P1M')).toBe(1);
    expect(periodMonths('P3M')).toBe(3);
    expect(periodMonths('P6M')).toBe(6);
    expect(periodMonths('P1Y')).toBe(12);
    expect(periodMonths('P1W')).toBeNull();
    expect(periodMonths(undefined)).toBeNull();
  });

  it('savings % is computed from the real prices', () => {
    // e.g. 6.00 / month vs 60.00 / 12 months -> 17%
    expect(savingsPercent(60_000_000, 12, 6_000_000)).toBe(17);
    expect(savingsPercent(35_000_000, 6, 6_000_000)).toBe(3);
    expect(savingsPercent(18_000_000, 3, 6_000_000)).toBeNull(); // no saving
    expect(savingsPercent(6_000_000, 1, 6_000_000)).toBeNull();
  });
});
