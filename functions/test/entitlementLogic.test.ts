import {
  addMonths,
  bestSubscription,
  computePlan,
  deriveEntitlement,
  GRACE_ACCESS_MS,
  hasPremiumAccess,
  trialWindow,
} from "../src/entitlement/logic";
import {SubscriptionInfo} from "../src/entitlement/types";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-08T12:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * DAY);

const sub = (over: Partial<SubscriptionInfo> = {}): SubscriptionInfo => ({
  id: "s1",
  platform: "google_play",
  status: "active",
  basePlanId: "pro-1-month",
  expiryTime: inDays(10),
  autoRenewing: true,
  ...over,
});

describe("trial", () => {
  test("6-month trial window", () => {
    const {trialEnd} = trialWindow(new Date("2026-01-15T10:00:00Z"), 6);
    expect(trialEnd.toISOString()).toBe("2026-07-15T10:00:00.000Z");
  });

  test("addMonths clamps to end of month", () => {
    expect(addMonths(new Date("2026-08-31T00:00:00Z"), 6).toISOString())
      .toBe("2027-02-28T00:00:00.000Z");
    expect(addMonths(new Date("2027-08-31T00:00:00Z"), 6).toISOString())
      .toBe("2028-02-29T00:00:00.000Z");
    expect(addMonths(new Date("2026-10-15T00:00:00Z"), 6).toISOString())
      .toBe("2027-04-15T00:00:00.000Z");
  });

  test("trial active -> trial (full access)", () => {
    expect(computePlan(inDays(5), null, now)).toBe("trial");
    expect(hasPremiumAccess(inDays(5), null, now)).toBe(true);
  });

  test("trial ended, no PRO -> free", () => {
    expect(computePlan(inDays(-1), null, now)).toBe("free");
    expect(hasPremiumAccess(inDays(-1), null, now)).toBe(false);
  });

  test("trial ends exactly now -> free", () => {
    expect(computePlan(now, null, now)).toBe("free");
  });
});

describe("PRO", () => {
  test("PRO active -> pro, even during trial", () => {
    expect(computePlan(inDays(-30), inDays(3), now)).toBe("pro");
    expect(computePlan(inDays(30), inDays(3), now)).toBe("pro");
  });

  test("PRO expired, trial ended -> free", () => {
    expect(computePlan(inDays(-30), inDays(-1), now)).toBe("free");
  });

  test("PRO expired but trial still running -> trial", () => {
    expect(computePlan(inDays(30), inDays(-1), now)).toBe("trial");
  });
});

describe("subscriptions -> entitlement", () => {
  test("active subscription grants PRO until expiry", () => {
    const e = deriveEntitlement(inDays(-1), [sub()], now);
    expect(e.plan).toBe("pro");
    expect(e.proExpiry).toEqual(inDays(10));
    expect(e.basePlanId).toBe("pro-1-month");
    expect(e.activeSubscriptionId).toBe("s1");
  });

  test("canceled (auto-renew off) keeps access until expiry", () => {
    const e = deriveEntitlement(inDays(-1), [sub({status: "canceled", autoRenewing: false})], now);
    expect(e.plan).toBe("pro");
    expect(e.autoRenewing).toBe(false);
  });

  test("canceled and past expiry -> free", () => {
    const expired = sub({status: "canceled", expiryTime: inDays(-1)});
    const e = deriveEntitlement(inDays(-1), [expired], now);
    expect(e.plan).toBe("free");
    expect(e.proExpiry).toBeNull();
  });

  test.each(["on_hold", "paused", "expired", "revoked", "replaced", "pending"] as const)(
    "%s gives no access even with a future expiry", (status) => {
      const e = deriveEntitlement(inDays(-1), [sub({status})], now);
      expect(e.plan).toBe("free");
    });

  test("grace period keeps access at least a day past now", () => {
    const e = deriveEntitlement(inDays(-1),
      [sub({status: "in_grace_period", expiryTime: inDays(-2)})], now);
    expect(e.plan).toBe("pro");
    expect(e.proExpiry!.getTime()).toBe(now.getTime() + GRACE_ACCESS_MS);
  });

  test("the subscription with the longest access wins", () => {
    const best = bestSubscription([
      sub({id: "a", expiryTime: inDays(5)}),
      sub({id: "b", expiryTime: inDays(40), basePlanId: "pro-3-months"}),
      sub({id: "c", status: "expired", expiryTime: inDays(90)}),
    ], now);
    expect(best?.sub.id).toBe("b");
  });

  test("no subscriptions during trial -> trial", () => {
    expect(deriveEntitlement(inDays(10), [], now).plan).toBe("trial");
  });
});
