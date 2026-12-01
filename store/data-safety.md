# Play Console: Data safety answers for Smart Rental Manager

Based on the code as of commit fe74734 (Firebase Auth/Firestore/Storage/Messaging/Analytics, Google Maps, notifee).
Re-check if new SDKs or data fields are added.

## Section 1: Data collection and security

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (Firebase and Google Maps use HTTPS) |
| Which ways do you provide for users to request that their data is deleted? | **Users can request data deletion**: in the app via Settings → Delete Account (password confirmation; deletes the Firebase account, Firestore data and uploaded photos immediately), or by email (privacy policy `#delete-account` section) |
| Account creation | **Username/email and password** |
| Delete account URL | `<privacy policy URL>#delete-account` |

## Section 2: Data types

"Shared" = **No** for everything. Google Firebase and Maps count as service providers, which Play does not treat as "sharing".
"Processed ephemerally" = **No** unless noted.

| Category | Data type | Collected | Required / Optional | Purposes |
|---|---|---|---|---|
| Location | **Precise location** | Yes | Optional | App functionality |
| Location | Approximate location | Yes | Optional | App functionality |
| Personal info | **Name** | Yes | Required | App functionality, Account management |
| Personal info | **Email address** | Yes | Required | App functionality, Account management |
| Personal info | **User IDs** | Yes | Required | App functionality, Account management |
| Personal info | **Phone number** | Yes (client phone numbers) | Optional | App functionality |
| Personal info | Address | Yes (property addresses) | Optional | App functionality |
| Photos and videos | **Photos** | Yes (profile photo, property photos) | Optional | App functionality |
| App activity | **App interactions** | Yes (Firebase Analytics) | Required | Analytics |
| App activity | Other user-generated content | Yes (property descriptions, visit notes) | Optional | App functionality |
| Device or other IDs | **Device or other IDs** | Yes (FCM token, Analytics app-instance ID) | Required | App functionality, Analytics |

**Not collected:** Financial info, Health, Messages, Audio, Files and docs (PDF/Excel exports stay on the device and are shared only by the user), Calendar, Contacts (the phone's address book is not read; client contacts are typed in by hand), Web browsing, App info and performance (no Crashlytics).

## Other App content answers

| Section | Answer |
|---|---|
| Ads | **No, my app does not contain ads** |
| App access | **All or some functionality is restricted**. Provide a test agency account (email + password) and steps: "Sign in → Home shows properties; Scheduled tab shows visits". |
| Target audience | **18 and over** (business tool) |
| Content rating | Category: **Utility, Productivity, Communication, or Other**. Answer **No** to violence, sexual content, language, controlled substances and gambling. "Users can interact/share content": **No** (data stays within each agency). "Shares user location with other users": **No**. |
| Government app / Financial features / Health | **No** |
| News app | **No** |

## Open items to fix before review

1. ~~No in-app account deletion~~: done. Settings → Delete Account, tested on the emulator on 2026-12-01.
2. **Placeholders** in `src/utilities/languageData/data.ts` (`Eemail`, `Address`, `accountControl`) still read `[Insert Email]` / `[Insert Address]`.
3. Fill `[CONTACT EMAIL]` in `store/privacy-policy.html` and host it at a public URL (GitHub Pages, Google Sites or the agency website).
