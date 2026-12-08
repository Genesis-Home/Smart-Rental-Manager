import {HttpsError} from "firebase-functions/v2/https";

/** Booking fields the app may set. Everything else is set by the server. */
export const CLIENT_BOOKING_FIELDS = [
  "clientName",
  "email",
  "phoneNum",
  "visitDates",
  "checkInTime",
  "checkOutTime",
  "property",
  "propertyId",
  "revenue",
  "numberOfVisitors",
  "numberOfInfants",
  "location",
  "agreedPrice",
  "advanceAmount",
  "notes",
  "imagesAfter",
] as const;

const MAX_STRING = 10_000;

function sanitizeValue(key: string, value: unknown): unknown {
  if (value === null) return null;
  switch (typeof value) {
  case "string":
    if (value.length > MAX_STRING) {
      throw new HttpsError("invalid-argument", `${key} is too long.`);
    }
    return value;
  case "number":
    if (!Number.isFinite(value)) throw new HttpsError("invalid-argument", `${key} is invalid.`);
    return value;
  case "boolean":
    return value;
  case "object":
    // arrays (imagesAfter) and objects (location) — size is bounded by Firestore's 1 MiB limit
    return value;
  default:
    throw new HttpsError("invalid-argument", `${key} is invalid.`);
  }
}

/** Keeps only whitelisted keys; drops undefined. */
export function pickBookingFields(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpsError("invalid-argument", "booking is required.");
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of CLIENT_BOOKING_FIELDS) {
    if (src[key] !== undefined) out[key] = sanitizeValue(key, src[key]);
  }
  return out;
}
