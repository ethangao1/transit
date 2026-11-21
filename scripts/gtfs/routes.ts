import type { Mode, RouteInfo, RoutesById } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";

export const DEFAULT_COLORS: Record<Mode, string> = {
  bus: "#4a90d9",
  metro: "#0033a0",
  tram: "#c8102e",
  rail: "#7b2d8e",
  ferry: "#00838f",
  other: "#666666",
};

export const DEFAULT_TEXT_COLOR = "#ffffff";

const BASIC_MODES: Record<number, Mode> = { 0: "tram", 1: "metro", 2: "rail", 3: "bus", 4: "ferry" };
/** Extended route types by hundred: 100s rail, 400s metro, 700s bus, 900s tram, 1000s ferry. */
const EXTENDED_MODES: Record<number, Mode> = { 1: "rail", 4: "metro", 7: "bus", 9: "tram", 10: "ferry" };

export function routeTypeToMode(routeType: number): Mode {
  if (!Number.isInteger(routeType) || routeType < 0) return "other";
  if (routeType < 100) return BASIC_MODES[routeType] ?? "other";
  return EXTENDED_MODES[Math.floor(routeType / 100)] ?? "other";
}

/** "002" -> "2", "R5" -> "R5", "" -> longName. */
export function normalizeShortName(shortName: string, longName: string): string {
  const trimmed = shortName.trim();
  if (trimmed === "") return longName.trim();
  const stripped = trimmed.replace(/^0+(?=\d)/, "");
  return stripped;
}

/** Returns "#rrggbb" for a GTFS colour like "0033a0", or the fallback when empty. */
export function normalizeColor(color: string, fallback: string): string {
  const trimmed = color.trim().replace(/^#/, "");
  return trimmed === "" ? fallback : `#${trimmed.toLowerCase()}`;
}

export interface ParsedRoutes {
  routes: RoutesById;
  /** Count of included routes per original route_type. */
  routeTypeCounts: Record<string, number>;
  /** Route ids dropped because their route_type is excluded. */
  excludedRouteIds: string[];
}

/** `excludedRouteTypes`: route_type values left out entirely (the agency's config). */
export function parseRoutes(csvText: string | Buffer, excludedRouteTypes: readonly number[] = []): ParsedRoutes {
  const excluded = new Set(excludedRouteTypes);
  const routes: RoutesById = {};
  const routeTypeCounts: Record<string, number> = {};
  const excludedRouteIds: string[] = [];

  for (const row of parseCsv(csvText)) {
    const routeType = Number(row.route_type);
    if (excluded.has(routeType)) {
      excludedRouteIds.push(row.route_id);
      continue;
    }
    const mode = routeTypeToMode(routeType);
    const longName = row.route_long_name ?? "";
    const route: RouteInfo = {
      routeId: row.route_id,
      shortName: normalizeShortName(row.route_short_name ?? "", longName),
      longName: longName.trim(),
      mode,
      color: normalizeColor(row.route_color ?? "", DEFAULT_COLORS[mode]),
      hasCustomColor: (row.route_color ?? "").trim() !== "",
      textColor: normalizeColor(row.route_text_color ?? "", DEFAULT_TEXT_COLOR),
    };
    routes[route.routeId] = route;
    routeTypeCounts[row.route_type] = (routeTypeCounts[row.route_type] ?? 0) + 1;
  }

  return { routes, routeTypeCounts, excludedRouteIds };
}
