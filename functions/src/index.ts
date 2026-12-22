import {setGlobalOptions} from "firebase-functions/v2";
import {REGION} from "./config";

setGlobalOptions({region: REGION, maxInstances: 10});

// Existing
export {sendScheduledNotifications} from "./notifications/sendScheduledNotifications";

// Plans & subscriptions
export {onUserCreated} from "./users/onUserCreated";
export {initEntitlement} from "./users/initEntitlement";
export {setSelectedApartment} from "./users/setSelectedApartment";
export {deleteAccount} from "./users/deleteAccount";
export {verifyGooglePurchase} from "./billing/verifyGooglePurchase";
export {onPlayNotification} from "./billing/onPlayNotification";
export {dailyEntitlementCheck} from "./scheduled/dailyEntitlementCheck";

// Bookings (plan-limited writes)
export {createBooking, updateBooking, deleteBooking} from "./bookings/callables";
export {onPropertyDeleted} from "./bookings/onPropertyDeleted";
