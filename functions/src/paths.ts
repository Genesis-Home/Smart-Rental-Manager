import {db} from "./admin";

export const entitlementRef = (uid: string) =>
  db.collection("users").doc(uid).collection("private").doc("entitlement");

export const subscriptionsCol = () => db.collection("subscriptions");
export const schedulesCol = () => db.collection("schedules");
export const propertiesCol = () => db.collection("properties");
