import {mapPlayState, needsAcknowledge, parsePlaySubscription} from "../src/billing/playMapping";

const response = {
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
  acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
  externalAccountIdentifiers: {obfuscatedExternalAccountId: "hash123"},
  latestOrderId: "GPA.1",
  lineItems: [{
    productId: "pro_subscription",
    expiryTime: "2027-01-08T12:00:00.000Z",
    autoRenewingPlan: {autoRenewEnabled: true},
    offerDetails: {basePlanId: "pro-3-months"},
  }],
};

describe("Google Play mapping", () => {
  test("maps every subscription state", () => {
    expect(mapPlayState("SUBSCRIPTION_STATE_ACTIVE")).toBe("active");
    expect(mapPlayState("SUBSCRIPTION_STATE_IN_GRACE_PERIOD")).toBe("in_grace_period");
    expect(mapPlayState("SUBSCRIPTION_STATE_ON_HOLD")).toBe("on_hold");
    expect(mapPlayState("SUBSCRIPTION_STATE_PAUSED")).toBe("paused");
    expect(mapPlayState("SUBSCRIPTION_STATE_CANCELED")).toBe("canceled");
    expect(mapPlayState("SUBSCRIPTION_STATE_EXPIRED")).toBe("expired");
    expect(mapPlayState("SUBSCRIPTION_STATE_PENDING")).toBe("pending");
    expect(mapPlayState("SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED")).toBe("expired");
    expect(mapPlayState(undefined)).toBe("expired");
  });

  test("parses the line item of our product", () => {
    const p = parsePlaySubscription(response, "pro_subscription")!;
    expect(p.status).toBe("active");
    expect(p.basePlanId).toBe("pro-3-months");
    expect(p.expiryTime?.toISOString()).toBe("2027-01-08T12:00:00.000Z");
    expect(p.autoRenewing).toBe(true);
    expect(p.acknowledged).toBe(false);
    expect(p.obfuscatedAccountId).toBe("hash123");
    expect(needsAcknowledge(p)).toBe(true);
  });

  test("other products are rejected", () => {
    expect(parsePlaySubscription(response, "something_else")).toBeNull();
  });

  test("acknowledged or inactive purchases are not acknowledged again", () => {
    const ackedResponse = {...response, acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED"};
    const acked = parsePlaySubscription(ackedResponse, "pro_subscription")!;
    expect(needsAcknowledge(acked)).toBe(false);
    const pending = parsePlaySubscription(
      {...response, subscriptionState: "SUBSCRIPTION_STATE_PENDING"}, "pro_subscription")!;
    expect(needsAcknowledge(pending)).toBe(false);
  });
});
