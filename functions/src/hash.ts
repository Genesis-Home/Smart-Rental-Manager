import {createHash} from "crypto";

export const sha256Hex = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");

/**
 * Value the app passes to Google Play as `obfuscatedAccountId`
 * (64 hex chars = Play's maximum length). Must match the app's implementation.
 */
export const accountHash = (uid: string): string => sha256Hex(uid);

/**
 * Document id for trialHistory: a deleted account's email, normalized and
 * hashed, so a new account with the same email does not get a second trial.
 */
export const emailKey = (email: string): string => sha256Hex(email.trim().toLowerCase());

/** Document id for a store purchase token (tokens are long and opaque). */
export const purchaseTokenHash = (token: string): string => sha256Hex(token);
