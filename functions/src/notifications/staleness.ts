/** Reminders more than this late are dropped instead of sent. */
export const MAX_REMINDER_DELAY_MS = 24 * 60 * 60 * 1000;

/**
 * True when a reminder is too old to be useful, e.g. a backlog that built up
 * while the sender was not deployed. Missing times count as stale.
 */
export function isStaleReminder(
  scheduledTime: {toMillis(): number} | null | undefined,
  nowMs: number,
  maxDelayMs = MAX_REMINDER_DELAY_MS,
): boolean {
  if (!scheduledTime || typeof scheduledTime.toMillis !== "function") return true;
  return nowMs - scheduledTime.toMillis() > maxDelayMs;
}
