// Format of public/gtfs/schedule.json (written by scripts/gtfs/schedule.ts, read in the browser).
// Plain types, no Next.js imports.
import type { Mode } from "../gtfs/types";

/** One service_id's calendar (calendar.txt + calendar_dates.txt). Dates are "YYYYMMDD". */
export interface ServiceCalendar {
  /** 7 characters, Monday first: "1111100" = weekdays. "0000000" when calendar.txt has no row. */
  days: string;
  /** Range for `days`; empty strings when calendar.txt has no row. */
  start: string;
  end: string;
  /** calendar_dates exception_type 1. */
  added: string[];
  /** calendar_dates exception_type 2. */
  removed: string[];
}

export interface ScheduleRoute {
  shortName: string;
  longName: string;
  mode: Mode;
  /** "#rrggbb" GTFS route colour (or the mode default). */
  color: string;
}

/** Stop as displayed: the parent station's name when there is one. */
export interface ScheduleStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

/** Shape coordinates ([lon, lat], 5 decimals) with cumulative distance in km at each point. */
export interface ScheduleShape {
  coords: [number, number][];
  dists: number[];
}

export interface ScheduleTrip {
  id: string;
  routeId: string;
  serviceId: string;
  headsign: string;
  shapeId: string;
  /** Indexes into `ScheduleFile.stops`, in stop order. */
  stops: number[];
  /** Arrival at each stop, seconds since service-day start (can exceed 86400). */
  arr: number[];
  /** Departure at each stop. Omitted when every departure equals its arrival. */
  dep?: number[];
  /** Distance along the shape at each stop, km. */
  dists: number[];
}

export interface ScheduleFile {
  version: 1;
  feedVersion: string;
  /** Agency timezone (IANA), used for service days and displayed times. */
  timezone: string;
  services: Record<string, ServiceCalendar>;
  routes: Record<string, ScheduleRoute>;
  stops: ScheduleStop[];
  shapes: Record<string, ScheduleShape>;
  trips: ScheduleTrip[];
}
