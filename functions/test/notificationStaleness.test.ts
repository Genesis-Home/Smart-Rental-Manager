import {isStaleReminder, MAX_REMINDER_DELAY_MS} from "../src/notifications/staleness";

const at = (ms: number) => ({toMillis: () => ms});
const NOW = Date.UTC(2027, 0, 5, 12, 0, 0);

describe("isStaleReminder", () => {
  test("sends reminders that are due or slightly late", () => {
    expect(isStaleReminder(at(NOW), NOW)).toBe(false);
    expect(isStaleReminder(at(NOW - 60_000), NOW)).toBe(false);
    expect(isStaleReminder(at(NOW - MAX_REMINDER_DELAY_MS), NOW)).toBe(false);
  });

  test("drops reminders more than a day late", () => {
    expect(isStaleReminder(at(NOW - MAX_REMINDER_DELAY_MS - 1), NOW)).toBe(true);
    expect(isStaleReminder(at(NOW - 30 * MAX_REMINDER_DELAY_MS), NOW)).toBe(true);
  });

  test("treats a missing or invalid time as stale", () => {
    expect(isStaleReminder(null, NOW)).toBe(true);
    expect(isStaleReminder(undefined, NOW)).toBe(true);
    expect(isStaleReminder({} as never, NOW)).toBe(true);
  });
});
