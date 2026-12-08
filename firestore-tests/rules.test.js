/**
 * Firestore Security Rules tests.
 * Run from this folder: `npm test` (starts the Firestore emulator automatically).
 */
const fs = require("fs");
const path = require("path");
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  where,
  Timestamp,
  setLogLevel,
} = require("firebase/firestore");

const DAY = 24 * 60 * 60 * 1000;
const future = () => Timestamp.fromMillis(Date.now() + 30 * DAY);
const past = () => Timestamp.fromMillis(Date.now() - DAY);

let testEnv;

setLogLevel("silent");

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-smartrental",
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8"),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

/** Seed data with rules disabled (like the Admin SDK in Cloud Functions). */
async function seed(fn) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
}

async function setEntitlement(uid, data) {
  await seed((db) => setDoc(doc(db, "users", uid, "private", "entitlement"), data));
}

const trialUser = (uid) => setEntitlement(uid, {
  plan: "trial", trialStart: past(), trialEnd: future(), proExpiry: null,
});
const expiredTrialUser = (uid) => setEntitlement(uid, {
  plan: "trial", trialStart: past(), trialEnd: past(), proExpiry: null,
});
const freeUser = (uid) => setEntitlement(uid, {
  plan: "free", trialStart: past(), trialEnd: past(), proExpiry: null,
  selectedApartmentId: "apt1",
});
const proUser = (uid) => setEntitlement(uid, {
  plan: "pro", trialStart: past(), trialEnd: past(), proExpiry: future(),
});
const expiredProUser = (uid) => setEntitlement(uid, {
  plan: "pro", trialStart: past(), trialEnd: past(), proExpiry: past(),
});

const db = (uid, claims = {}) => testEnv.authenticatedContext(uid, claims).firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();

const property = (owner, extra = {}) => ({
  title: "Apt", createdBy: owner, revenue: 0, createdAt: Timestamp.now(), ...extra,
});

describe("entitlement / usage / subscriptions are server-only", () => {
  test("user can read own entitlement but not write it", async () => {
    await trialUser("alice");
    const ref = doc(db("alice"), "users", "alice", "private", "entitlement");
    await assertSucceeds(getDoc(ref));
    await assertFails(setDoc(ref, { plan: "pro", proExpiry: future() }));
    await assertFails(updateDoc(ref, { trialEnd: future() }));
    await assertFails(deleteDoc(ref));
  });

  test("user cannot create entitlement or usage docs", async () => {
    await assertFails(setDoc(doc(db("alice"), "users", "alice", "private", "entitlement"),
        { plan: "pro", proExpiry: future() }));
    await assertFails(setDoc(doc(db("alice"), "users", "alice", "private", "usage"),
        { activeBookings: 0 }));
  });

  test("user cannot read someone else's entitlement", async () => {
    await trialUser("bob");
    await assertFails(getDoc(doc(db("alice"), "users", "bob", "private", "entitlement")));
  });

  test("subscriptions: read own only, never write", async () => {
    await seed((d) => setDoc(doc(d, "subscriptions", "h1"), { uid: "alice", status: "active" }));
    await assertSucceeds(getDoc(doc(db("alice"), "subscriptions", "h1")));
    await assertFails(getDoc(doc(db("bob"), "subscriptions", "h1")));
    await assertFails(setDoc(doc(db("alice"), "subscriptions", "h2"),
        { uid: "alice", status: "active" }));
    await assertFails(updateDoc(doc(db("alice"), "subscriptions", "h1"), { status: "active" }));
  });
});

describe("users", () => {
  test("signup can create own user doc", async () => {
    await assertSucceeds(setDoc(doc(db("alice"), "users", "alice"),
        { userId: "alice", email: "a@x.com" }));
  });

  test("cannot create or read another user's doc", async () => {
    await assertFails(setDoc(doc(db("alice"), "users", "bob"), { userId: "bob" }));
    await seed((d) => setDoc(doc(d, "users", "bob"), { userId: "bob" }));
    await assertFails(getDoc(doc(db("alice"), "users", "bob")));
  });

  test("can update own profile (e.g. FCM tokens) even on Free plan", async () => {
    await freeUser("alice");
    await seed((d) => setDoc(doc(d, "users", "alice"), { userId: "alice" }));
    await assertSucceeds(updateDoc(doc(db("alice"), "users", "alice"), { tokens: ["t"] }));
    await assertFails(updateDoc(doc(db("alice"), "users", "alice"), { userId: "bob" }));
  });

  test("admin can read any user", async () => {
    await seed((d) => setDoc(doc(d, "users", "bob"), { userId: "bob" }));
    await assertSucceeds(getDoc(doc(db("admin", { admin: true }), "users", "bob")));
  });

  test("unauthenticated has no access", async () => {
    await seed((d) => setDoc(doc(d, "users", "bob"), { userId: "bob" }));
    await assertFails(getDoc(doc(anon(), "users", "bob")));
  });
});

describe("apartments (properties)", () => {
  test.each([
    ["trial", trialUser],
    ["pro", proUser],
  ])("%s user can create, update and delete own apartment", async (_n, setup) => {
    await setup("alice");
    const ref = doc(db("alice"), "properties", "p1");
    await assertSucceeds(setDoc(ref, property("alice")));
    await assertSucceeds(updateDoc(ref, { title: "New" }));
    await assertSucceeds(deleteDoc(ref));
  });

  test.each([
    ["free", freeUser],
    ["expired trial", expiredTrialUser],
    ["expired pro", expiredProUser],
    ["no entitlement doc", async () => {}],
  ])("%s user cannot create, update or delete apartments", async (_n, setup) => {
    await setup("alice");
    await seed((d) => setDoc(doc(d, "properties", "apt1"), property("alice")));
    await assertFails(setDoc(doc(db("alice"), "properties", "p2"), property("alice")));
    await assertFails(updateDoc(doc(db("alice"), "properties", "apt1"), { title: "x" }));
    await assertFails(deleteDoc(doc(db("alice"), "properties", "apt1")));
  });

  test("free user can still read all own apartments (view-only)", async () => {
    await freeUser("alice");
    await seed(async (d) => {
      await setDoc(doc(d, "properties", "apt1"), property("alice"));
      await setDoc(doc(d, "properties", "apt2"), property("alice"));
    });
    const snap = await assertSucceeds(getDocs(query(
        collection(db("alice"), "properties"), where("createdBy", "==", "alice"))));
    expect(snap.size).toBe(2);
  });

  test("cannot read other users' apartments or list the whole collection", async () => {
    await trialUser("alice");
    await seed((d) => setDoc(doc(d, "properties", "b1"), property("bob")));
    await assertFails(getDoc(doc(db("alice"), "properties", "b1")));
    await assertFails(getDocs(collection(db("alice"), "properties")));
  });

  test("cannot create an apartment for someone else", async () => {
    await trialUser("alice");
    await assertFails(setDoc(doc(db("alice"), "properties", "p1"), property("bob")));
  });

  test("client cannot change revenue or owner", async () => {
    await proUser("alice");
    await seed((d) => setDoc(doc(d, "properties", "p1"), property("alice")));
    await assertFails(updateDoc(doc(db("alice"), "properties", "p1"), { revenue: 999 }));
    await assertFails(updateDoc(doc(db("alice"), "properties", "p1"), { createdBy: "bob" }));
  });

  test("admin bypasses plan limits", async () => {
    await assertSucceeds(setDoc(doc(db("admin", { admin: true }), "properties", "p1"),
        property("admin")));
  });
});

describe("bookings (schedules) — writes only through Cloud Functions", () => {
  const booking = (owner, extra = {}) => ({
    createdBy: owner, propertyId: "apt1", visitDates: "Jan 1, 2027 - Jan 3, 2027", ...extra,
  });

  test.each([
    ["trial", trialUser],
    ["pro", proUser],
    ["free", freeUser],
  ])("%s user cannot write bookings directly", async (_n, setup) => {
    await setup("alice");
    await seed((d) => setDoc(doc(d, "schedules", "s1"), booking("alice")));
    await assertFails(setDoc(doc(db("alice"), "schedules", "s2"), booking("alice")));
    await assertFails(updateDoc(doc(db("alice"), "schedules", "s1"), { notes: "x" }));
    await assertFails(deleteDoc(doc(db("alice"), "schedules", "s1")));
  });

  test("free user can read own bookings in every apartment", async () => {
    await freeUser("alice");
    await seed(async (d) => {
      await setDoc(doc(d, "schedules", "s1"), booking("alice", { propertyId: "apt1" }));
      await setDoc(doc(d, "schedules", "s2"), booking("alice", { propertyId: "apt2" }));
    });
    const snap = await assertSucceeds(getDocs(query(
        collection(db("alice"), "schedules"), where("createdBy", "==", "alice"))));
    expect(snap.size).toBe(2);
  });

  test("cannot read other users' bookings; admin can list all", async () => {
    await seed((d) => setDoc(doc(d, "schedules", "s1"), booking("bob")));
    await assertFails(getDoc(doc(db("alice"), "schedules", "s1")));
    await assertSucceeds(getDocs(collection(db("admin", { admin: true }), "schedules")));
  });
});

describe("contacts", () => {
  const contact = (owner) => ({ name: "C", createdBy: owner });

  test("trial user can create and edit contacts", async () => {
    await trialUser("alice");
    const ref = doc(db("alice"), "contacts", "c1");
    await assertSucceeds(setDoc(ref, contact("alice")));
    await assertSucceeds(updateDoc(ref, { name: "D" }));
  });

  test("free user can read and delete but not create or edit", async () => {
    await freeUser("alice");
    await seed((d) => setDoc(doc(d, "contacts", "c1"), contact("alice")));
    await assertSucceeds(getDoc(doc(db("alice"), "contacts", "c1")));
    await assertFails(setDoc(doc(db("alice"), "contacts", "c2"), contact("alice")));
    await assertFails(updateDoc(doc(db("alice"), "contacts", "c1"), { name: "D" }));
    await assertSucceeds(deleteDoc(doc(db("alice"), "contacts", "c1")));
  });
});

describe("notifications", () => {
  test("user manages own scheduled notifications only", async () => {
    const mine = { userId: "alice", bookingId: "s1", scheduledTime: future() };
    await assertSucceeds(setDoc(doc(db("alice"), "scheduledNotifications", "n1"), mine));
    await assertFails(setDoc(doc(db("alice"), "scheduledNotifications", "n2"),
        { ...mine, userId: "bob" }));
    await assertSucceeds(getDocs(query(collection(db("alice"), "scheduledNotifications"),
        where("bookingId", "==", "s1"), where("userId", "==", "alice"))));
    await assertSucceeds(deleteDoc(doc(db("alice"), "scheduledNotifications", "n1")));
  });

  test("delivered notifications are read-only for the owner", async () => {
    await seed((d) => setDoc(doc(d, "deliveredNotifications", "d1"), { userId: "alice" }));
    await assertSucceeds(getDoc(doc(db("alice"), "deliveredNotifications", "d1")));
    await assertFails(getDoc(doc(db("bob"), "deliveredNotifications", "d1")));
    await assertFails(setDoc(doc(db("alice"), "deliveredNotifications", "d2"),
        { userId: "alice" }));
  });
});

describe("unknown collections are denied", () => {
  test("random collection", async () => {
    await assertFails(setDoc(doc(db("alice"), "foo", "bar"), { a: 1 }));
  });
});
