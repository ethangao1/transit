// Display helpers for scheduled times. Pure, shared by the map UI and tests.

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

/** Clock time in the agency timezone, e.g. "10:42 AM". */
export function formatClockTime(epochMs: number, timezone: string): string {
  let f = clockFormatters.get(timezone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
    clockFormatters.set(timezone, f);
  }
  return f.format(epochMs);
}
