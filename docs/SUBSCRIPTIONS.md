# Plans, free trial and PRO subscriptions

Android / Google Play only for now. The data model is store-agnostic (`platform` field) so Apple IAP or Stripe can be added later.

## How it works

| Plan | When | What the user can do |
|---|---|---|
| `trial` | 6 months from sign-up (no card, handled by us — **no** Google Play trial offer) | Everything (same as PRO) |
| `pro` | Active Google Play subscription | Everything, unlimited |
| `free` | Trial over and no active PRO | View all apartments / bookings / contacts. Create, edit and delete bookings **only in the selected apartment**, max **1 active booking** (end date today or later) in total. No new apartments, no apartment edits, no new / edited contacts. |

Admins (custom claim `admin: true`) are never limited.

**Single source of truth:** `users/{uid}/private/entitlement`, written only by Cloud Functions. The app listens to it in real time (`src/services/subscription/entitlementSync.ts`) and the Firestore Rules / functions enforce the same timestamps (`trialEnd`, `proExpiry`). The client never decides anything on its own.

### Firestore

| Path | Written by | Content |
|---|---|---|
| `users/{uid}/private/entitlement` | Functions only | `plan, trialStart, trialEnd, proExpiry, proStatus, basePlanId, platform, autoRenewing, activeSubscriptionId, selectedApartmentId, accountHash, updatedAt` |
| `subscriptions/{sha256(purchaseToken)}` | Functions only | `uid, platform: "google_play", productId, basePlanId, purchaseToken, status, expiryTime, autoRenewing, acknowledged, linkedPurchaseToken, latestOrderId, testPurchase, updatedAt` |
| `schedules/{id}` (bookings) | Functions only (`createBooking`, `updateBooking`, `deleteBooking`) | existing fields + `startDate`, `endDate` (Timestamps) |

`status`: `pending, active, in_grace_period, on_hold, paused, canceled, expired, revoked, replaced`. `canceled` still gives access until `expiryTime`, and `in_grace_period` gives access too. All other statuses give no access.

### Cloud Functions (`functions/`, TypeScript)

| Function | Type | Purpose |
|---|---|---|
| `onUserCreated` | Auth onCreate (1st gen, the only Auth trigger available) | Creates the entitlement with a 6-month trial |
| `initEntitlement` | Callable | Called by the app when the signed-in user has no entitlement (accounts from before the plans release): starts the 6-month trial on that first sign-in. Never changes an existing entitlement |
| `verifyGooglePurchase` | callable | Verifies a purchase with `purchases.subscriptionsv2.get`, checks `obfuscatedExternalAccountId == sha256(uid)`, rejects tokens linked to another user, acknowledges, updates the entitlement |
| `onPlayNotification` | Pub/Sub (RTDN topic) | Re-fetches the subscription from Google on every notification (renew, cancel, expire, grace, hold, pause, revoke, refund) |
| `dailyEntitlementCheck` | Scheduler, daily 03:00 UTC | Re-checks subscriptions expiring within 2 days, moves ended trials / PRO to `free` |
| `setSelectedApartment` | callable | Free plan apartment (must be the caller's; can be changed freely) |
| `createBooking` / `updateBooking` / `deleteBooking` | callable | Booking writes with the Free plan limits, enforced in a transaction |
| `onPropertyDeleted` | Firestore trigger | Deletes the apartment's bookings and reminders, clears the selection |
| `deleteAccount` | callable | Settings → Delete account (Google Play requirement). Needs a sign-in within the last 5 minutes (the app re-asks the password). Turns off auto-renew of Google Play subscriptions (best effort), deletes apartments, bookings, contacts, reminders, notifications, subscriptions, uploaded photos, `users/{uid}` with `private/*`, then the Auth account. Keeps only `trialHistory/{sha256(email)}` (trial start/end) so signing up again with the same email does not give a second trial |
| `sendScheduledNotifications` | unchanged | Booking reminders (ported 1:1 to TypeScript) |

Why bookings go through functions instead of direct writes + Rules: the active-booking limit needs a count across bookings and booking dates are strings (`visitDates`). Rules can do neither. A transaction in a function is exact and race-free.

## Configuration

`functions/.env` (committed, no secrets):

| Param | Default | Meaning |
|---|---|---|
| `PLAY_PACKAGE_NAME` | `com.smartrentalmanager` | Android applicationId |
| `PLAY_PRODUCT_ID` | `pro_subscription` | Subscription product id |
| `PLAY_RTDN_TOPIC` | `play-billing-rtdn` | Pub/Sub topic for RTDN |
| `APP_TIMEZONE` | `Europe/Athens` | Decides what "today" is for active bookings |

App side: `src/services/subscription/config.ts` (`PRO_PRODUCT_ID`, base plan ids). Prices are **never** in the app: they come from Google Play, localized.

No service-account keys anywhere: functions call Google Play with their own runtime service account.

## One-time setup

### Firebase / Google Cloud
1. The project must be on the **Blaze** plan. It already is if `sendScheduledNotifications` is deployed.
2. In Google Cloud Console for `smartrental-8c487`, enable the **Google Play Android Developer API**.
3. Create the Pub/Sub topic: `gcloud pubsub topics create play-billing-rtdn --project smartrental-8c487`
4. Allow Google Play to publish to it:
   ```sh
   gcloud pubsub topics add-iam-policy-binding play-billing-rtdn \
     --project smartrental-8c487 \
     --member serviceAccount:google-play-developer-notifications@system.gserviceaccount.com \
     --role roles/pubsub.publisher
   ```

### Google Play Console
1. **Monetize → Products → Subscriptions → Create subscription**, with product id `pro_subscription`.
2. Add 4 **auto-renewing** base plans. Don't add any offers or free trials.

   Prices are VAT-inclusive in Greece. Play Console takes a pre-tax price, adds each country's VAT and rounds to .99, so enter the pre-tax amount for all countries:

   | Base plan id | Billing period | Entered (pre-tax) | Greece (incl. 24% VAT) |
   |---|---|---|---|
   | `pro-1-month` | 1 month | 4.84 € | 5.99 € |
   | `pro-3-months` | 3 months | 14.52 € | 17.99 € |
   | `pro-6-months` | 6 months | 28.23 € | 34.99 € |
   | `pro-12-months` | 12 months | 48.39 € | 59.99 € |

   Activate all 4. A grace period and account hold are recommended; both are supported.
3. **Users and permissions → Invite new user**: the functions' runtime service account. 2nd-gen functions use the default compute account `PROJECT_NUMBER-compute@developer.gserviceaccount.com`. Find it in Cloud Console → IAM. Give it, for this app: *View app information*, *View financial data*, *Manage orders and subscriptions*. It can take up to 24 h to become effective.
4. **Monetize → Monetization setup → Real-time developer notifications**: set the topic `projects/smartrental-8c487/topics/play-billing-rtdn`, enable subscription and voided-purchase notifications, and press **Send test notification**. The function log shows `RTDN test notification received`.
5. **Setup → License testing**: add your tester Google accounts.

## Deploy (order matters)

```sh
# 1. Functions + indexes (Node 22)
#    Name the functions: production also runs the old `api` (email) function,
#    which is not in this codebase, and a plain `--only functions` deletes it.
#    Already deployed on 2026-12-21/22: everything except sendScheduledNotifications.
#    sendScheduledNotifications drops reminders more than a day late, so the
#    backlog that built up while it was not deployed is not sent.
cd functions && npm ci && npm test && cd ..
firebase deploy --only firestore:indexes,functions:sendScheduledNotifications,functions:onUserCreated,functions:initEntitlement,functions:setSelectedApartment,functions:deleteAccount,functions:verifyGooglePurchase,functions:onPlayNotification,functions:dailyEntitlementCheck,functions:createBooking,functions:updateBooking,functions:deleteBooking,functions:onPropertyDeleted

# 2. Booking dates and admin claim. Existing users get no trial here: theirs
#    starts on their first sign-in to the new app (`initEntitlement`).
#    Pass --release=YYYY-MM-DD only to give everyone a trial from a fixed date.
#    (Application Default Credentials of an account with access to the project)
gcloud auth application-default login
cd functions
GOOGLE_CLOUD_PROJECT=smartrental-8c487 npm run migrate -- --admin-email=admin@gmail.com --dry-run
GOOGLE_CLOUD_PROJECT=smartrental-8c487 npm run migrate -- --admin-email=admin@gmail.com
cd ..

# 3. Release the new app version on Google Play (internal → production)

# 4. Only after most users have updated: lock the database down
firebase deploy --only firestore:rules
```

* Step 4 replaces the old open rules (`allow read, write: if true`). After it, **old app versions can no longer create, edit or delete bookings**: they wrote them directly. Give users time to update, or force an update, before deploying the rules.
* The migration is idempotent and never shortens an existing trial. The admin has to sign out and back in once, or simply reopen the app, for the claim to apply.
* If the Firestore database is not in `us-central1`/`nam5` and the `onPropertyDeleted` deploy complains about the region, set that function's `region` to the database location.

## Tests

```sh
# Cloud Functions: plan, booking-limit and Google Play mapping logic
cd functions && npm test

# Security Rules (needs Java 21, e.g. Android Studio's JBR)
cd firestore-tests && npm install && npm test

# App: client-side plan logic
npx jest __tests__/plan.test.ts
```

End-to-end checks against the emulators (Auth + Firestore + Functions) were run for the trial, booking limits, apartment selection and cascade deletes:
`firebase emulators:start --only functions,firestore,auth,pubsub --project demo-smartrental`.

### Running the app against the emulators (debug builds only)
1. Start the emulators with the app's real project id, so the app's requests match:
   `firebase emulators:start --only auth,firestore,functions,pubsub --project smartrental-8c487`
2. In `.env` set `USE_FIREBASE_EMULATOR=true`. Use `FIREBASE_EMULATOR_HOST=10.0.2.2` for the Android emulator, or your PC's LAN IP for a physical device.
3. Restart Metro with `--reset-cache`, because `.env` values are inlined at bundle time.

Auth, Firestore and callable functions then go to the emulators. Storage, Google Play Billing and email still use the real services. Release builds ignore the switch (`__DEV__` check in `src/config/firebaseEmulator.ts`).

## Manual test checklist (real device, Play internal testing)

Preparation: upload a build to the **internal testing** track, add testers as **license testers**, install from the Play link. License testers get short renewal periods: 1 month = 5 min, 3 months = 10 min, 6 months = 15 min, 1 year = 30 min. A subscription renews up to 6 times.

Trial / Free plan:
- [ ] New sign-up → Home shows "Free trial: 182 days left". Everything works.
- [ ] Settings → Subscription shows the trial status.
- [ ] Simulate trial end: in the Firebase console set `users/{uid}/private/entitlement.trialEnd` to a past date. The app switches to the Free plan immediately, without a restart.
- [ ] Free: you are asked to choose an apartment. Choose one, then change it again (allowed freely).
- [ ] Free: create 1 booking in the selected apartment → OK. A 2nd active booking → "Upgrade to PRO" prompt.
- [ ] Free: a past-dated booking is allowed. Edit / delete in the selected apartment → OK.
- [ ] Free: another apartment → it shows "View only", and book / edit / delete there → prompt.
- [ ] Free: add apartment, edit apartment, delete apartment, add contact → prompt. Viewing everything still works.

Purchase:
- [ ] Subscription screen shows 4 plans with **Google's** localized prices and savings %.
- [ ] Buy each base plan with a test card → "PRO activated". The app unlocks without a restart. `subscriptions/{hash}` shows `active`, `acknowledged: true`.
- [ ] Cancel in the purchase sheet → "Purchase cancelled", nothing changes.
- [ ] "Slow test card, approves after a few minutes" → "Payment pending". PRO unlocks once approved.
- [ ] "Test card, always declines" → error message, still Free.
- [ ] Renewal: wait for the accelerated period. `expiryTime` moves forward via RTDN (check the `onPlayNotification` logs).
- [ ] Cancel in Play (Manage subscription button) → still PRO until expiry, shows "Access until …". Then back to Free after it expires.
- [ ] Grace period / account hold (switch the test card to declining before renewal) → a warning is shown; on hold → Free.
- [ ] Refund / revoke the order in Play Console → access removed (status `revoked`).
- [ ] Restore purchases after reinstalling → PRO again.
- [ ] Log in on a second device with the same app account → PRO (comes from the entitlement, not the device).
- [ ] Same Google account but a **different** app account → Restore says the purchase belongs to another account. Server rejects it.
- [ ] Admin account (custom claim) is never limited and still sees "show all" in Export / Contacts.

## Known limitations / follow-ups
- `react-native-iap` is pinned to **14.5.0**, which uses Play Billing Library 8.0.0. Newer versions need Kotlin 2.2, AGP ≥ 8.9 and compileSdk 36, while RN 0.79 ships Kotlin 2.0 / AGP 8.8 / compileSdk 35. Upgrade it together with React Native.
- Google Play's target-API requirement moves to API 36. Plan the RN / AGP / compileSdk upgrade before the next deadline.
- iOS is out of scope. On iOS the subscription screen shows a notice instead of plans. Adding Apple means a `verifyApplePurchase` function plus App Store Server Notifications writing the same `subscriptions` / `entitlement` docs.
- `__tests__/App.test.tsx` (pre-existing) does not run because native modules are not mocked.
