// GTFS service days in the agency timezone. Pure, framework-free; works in Node and the browser.
// Dates are "YYYYMMDD" strings, as in calendar.txt.
import type { ServiceCalendar } from "./types";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(tz: string): Intl.DateTimeFormat {
  let f = dateFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dateFormatters.set(tz, f);
  }
  return f;
}

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsFormatters.set(tz, f);
  }
  return f;
}

/** Calendar date ("YYYYMMDD") of an instant in `tz`. */
export function localDate(epochMs: number, tz: string): string {
  // en-CA formats as YYYY-MM-DD.
  return dateFormatter(tz).format(epochMs).replace(/-/g, "");
}

function parseDate(date: string): [number, number, number] {
  return [Number(date.slice(0, 4)), Number(date.slice(4, 6)), Number(date.slice(6, 8))];
}

/** `date` plus `days` calendar days. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, "0")}${String(t.getUTCDate()).padStart(2, "0")}`;
}

/** 0 = Monday … 6 = Sunday (matches `ServiceCalendar.days`). */
export function weekdayIndex(date: string): number {
  const [y, m, d] = parseDate(date);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Offset of `tz` from UTC at an instant, in ms (e.g. -8 h for Vancouver in winter). */
function tzOffsetMs(epochMs: number, tz: string): number {
  const p: Record<string, number> = {};
  for (const part of partsFormatter(tz).formatToParts(epochMs)) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/**
 * Start of a GTFS service day: local noon minus 12 h (GTFS reference). Equals local midnight
 * except on DST change days, where stop times are still measured from "noon − 12 h".
 */
export function serviceDayStartMs(date: string, tz: string): number {
  const [y, m, d] = parseDate(date);
  const noonAsUtc = Date.UTC(y, m - 1, d, 12);
  let noon = noonAsUtc - tzOffsetMs(noonAsUtc, tz);
  noon = noonAsUtc - tzOffsetMs(noon, tz);
  return noon - 12 * 3600 * 1000;
}

/** Whether the service runs on `date`: added exceptions win, then removed, then weekday within range. */
export function isServiceActive(service: ServiceCalendar, date: string): boolean {
  if (service.added.includes(date)) return true;
  if (service.removed.includes(date)) return false;
  if (!service.start || !service.end || date < service.start || date > service.end) return false;
  return service.days[weekdayIndex(date)] === "1";
}
