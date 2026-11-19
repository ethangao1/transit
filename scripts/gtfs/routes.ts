import type { Mode, RouteInfo, RoutesById } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";

/**
 * Route types left out of the project entirely.
 * 715 = HandyDART (on-demand service with no fixed route).
 */
export const EXCLUDED_ROUTE_TYPES: ReadonlySet<number> = new Set([715]);

export const DEFAULT_COLORS: Record<Mode, string> = {
  bus: "#4a90d9",
  skytrain: "#0033a0",
  rail: "#7b2d8e",
  ferry: "#00838f",
  other: "#666666",
};

export const DEFAULT_TEXT_COLOR = "#ffffff";

export function routeTypeToMode(routeType: number): Mode {
  switch (routeType) {
    case 3:
      return "bus";
    case 1:
      return "skytrain";
    case 2:
      return "rail";
    case 4:
      return "ferry";
    default:
      return "other";
  }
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

export function parseRoutes(csvText: string | Buffer): ParsedRoutes {
  const routes: RoutesById = {};
  const routeTypeCounts: Record<string, number> = {};
  const excludedRouteIds: string[] = [];

  for (const row of parseCsv(csvText)) {
    const routeType = Number(row.route_type);
    if (EXCLUDED_ROUTE_TYPES.has(routeType)) {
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
