import { describe, expect, it } from "vitest";
import { addDays, isServiceActive, localDate, serviceDayStartMs, weekdayIndex } from "../../lib/schedule/serviceDays";
import type { ServiceCalendar } from "../../lib/schedule/types";

const TZ = "America/Vancouver";
const HOUR = 3600_000;

describe("dates", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("20261231", 1)).toBe("20270101");
    expect(addDays("20260301", -1)).toBe("20260228");
  });

  it("gives Monday = 0 … Sunday = 6", () => {
    expect(weekdayIndex("20261116")).toBe(0); // Monday
    expect(weekdayIndex("20261122")).toBe(6); // Sunday
  });

  it("finds the local date in the agency timezone", () => {
    // BC has been on permanent UTC−7 since 8 Mar 2026 (tz 2026b), so no fall-back in November.
    // 2026-11-19 06:30 UTC = 2026-11-18 23:30 in Vancouver.
    expect(localDate(Date.UTC(2026, 10, 19, 6, 30), TZ)).toBe("20261118");
    expect(localDate(Date.UTC(2026, 10, 19, 7, 30), TZ)).toBe("20261119");
  });
});

describe("serviceDayStartMs", () => {
  it("is local midnight on normal days", () => {
    expect(serviceDayStartMs("20261119", TZ)).toBe(Date.UTC(2026, 10, 19, 7));
    expect(serviceDayStartMs("20260701", TZ)).toBe(Date.UTC(2026, 6, 1, 7));
    expect(serviceDayStartMs("20260101", TZ)).toBe(Date.UTC(2026, 0, 1, 8)); // before the change: UTC−8
  });

  // Los Angeles still changes clocks, so it covers both DST transitions.
  const LA = "America/Los_Angeles";

  it("is noon minus 12 h on DST change days", () => {
    // 8 Mar 2026: clocks go forward at 02:00. Noon is 19:00 UTC (PDT), so the day starts at 07:00 UTC,
    // which is 23:00 local on the previous evening.
    expect(serviceDayStartMs("20260308", LA)).toBe(Date.UTC(2026, 2, 8, 7));
    // 1 Nov 2026: clocks go back at 02:00. Noon is 20:00 UTC (PST), so the day starts at 08:00 UTC = 01:00 PDT.
    expect(serviceDayStartMs("20261101", LA)).toBe(Date.UTC(2026, 10, 1, 8));
    expect(serviceDayStartMs("20261101", LA) + 12 * HOUR).toBe(Date.UTC(2026, 10, 1, 20));
    // Vancouver's last change (8 Mar 2026) follows the same rule.
    expect(serviceDayStartMs("20260308", TZ)).toBe(Date.UTC(2026, 2, 8, 7));
  });
});

describe("isServiceActive", () => {
  const weekdays: ServiceCalendar = {
    days: "1111100",
    start: "20260907",
    end: "20270103",
    added: ["20261128"],
    removed: ["20261225"],
  };

  it("follows the weekday rule within the date range", () => {
    expect(isServiceActive(weekdays, "20261119")).toBe(true); // Thursday
    expect(isServiceActive(weekdays, "20261121")).toBe(false); // Saturday
  });

  it("applies added and removed dates", () => {
    expect(isServiceActive(weekdays, "20261128")).toBe(true); // Saturday, added
    expect(isServiceActive(weekdays, "20261225")).toBe(false); // Friday, removed
  });

  it("is inactive outside the range", () => {
    expect(isServiceActive(weekdays, "20260904")).toBe(false);
    expect(isServiceActive(weekdays, "20270104")).toBe(false);
  });

  it("supports services defined only by calendar_dates", () => {
    const only: ServiceCalendar = { days: "0000000", start: "", end: "", added: ["20261230"], removed: [] };
    expect(isServiceActive(only, "20261230")).toBe(true);
    expect(isServiceActive(only, "20261231")).toBe(false);
  });
});
