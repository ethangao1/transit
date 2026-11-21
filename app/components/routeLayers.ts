import type { ExpressionSpecification, FilterSpecification, LineLayerSpecification } from "maplibre-gl";
import type { AgencyConfig } from "@/lib/agencies";
import type { Mode } from "@/lib/gtfs/types";

/** Source id of an agency's routes. */
export function routesSourceId(agencyId: string): string {
  return `${agencyId}-routes`;
}

/** URL of an agency's routes.geojson (built into public/gtfs/<id>/). */
export function routesUrl(agency: Pick<AgencyConfig, "publicUrl">): string {
  return `${agency.publicUrl}/routes.geojson`;
}

/**
 * Route layer tiers, bottom to top. Each tier is its own MapLibre layer, so the draw order
 * is fixed by the layer order regardless of feature order in the GeoJSON.
 */
const TIER_SUFFIXES = {
  bus: "routes-bus", // regular buses (default colour)
  busCustom: "routes-bus-custom", // buses with their own colour (e.g. RapidBus, 99 B-Line)
  rail: "routes-rail", // commuter rail (e.g. West Coast Express)
  metroFerry: "routes-metro-ferry", // metro, tram and ferry (e.g. SkyTrain, SeaBus, TTC subway and streetcars)
  selected: "routes-selected", // currently selected route(s), always on top
} as const;

export type RouteLayerIds = Record<keyof typeof TIER_SUFFIXES, string>;

/** An agency's route layer ids, e.g. "translink-routes-bus". */
export function routeLayerIds(agencyId: string): RouteLayerIds {
  return Object.fromEntries(
    Object.entries(TIER_SUFFIXES).map(([key, suffix]) => [key, `${agencyId}-${suffix}`]),
  ) as RouteLayerIds;
}

const mode: ExpressionSpecification = ["get", "mode"];
const isBus: ExpressionSpecification = ["==", mode, "bus"];
const hasCustomColor: ExpressionSpecification = ["==", ["get", "hasCustomColor"], true];

type TierKey = Exclude<keyof typeof TIER_SUFFIXES, "selected">;

/** Tier filters. "other" (no such routes today) falls in with regular buses. */
const TIER_FILTERS: Record<TierKey, FilterSpecification> = {
  bus: ["any", ["all", isBus, ["!", hasCustomColor]], ["==", mode, "other"]],
  busCustom: ["all", isBus, hasCustomColor],
  rail: ["==", mode, "rail"],
  metroFerry: ["in", mode, ["literal", ["metro", "tram", "ferry"]]],
};

/** An agency's route tier layer ids with their base filters (excludes the selected layer). */
export function routeTierFilters(agencyId: string): [string, FilterSpecification][] {
  const ids = routeLayerIds(agencyId);
  return (Object.keys(TIER_FILTERS) as TierKey[]).map((key) => [ids[key], TIER_FILTERS[key]]);
}

/** Matches features whose `mode` is one of `modes`. */
export function modeFilter(modes: readonly Mode[]): ExpressionSpecification {
  return ["in", mode, ["literal", [...modes]]];
}

/**
 * Filter for a route tier layer when only `visibleModes` are shown (null = all modes).
 * The selected layer is left alone, so a selected route stays visible even if its mode is off.
 */
export function tierFilterForModes(baseFilter: FilterSpecification, visibleModes: readonly Mode[] | null): FilterSpecification {
  if (visibleModes === null) return baseFilter;
  return ["all", baseFilter as ExpressionSpecification, modeFilter(visibleModes)];
}

/** Filter for the selected-route layer. An empty list matches nothing. */
export function selectedRoutesFilter(routeIds: readonly string[]): FilterSpecification {
  return ["in", ["get", "routeId"], ["literal", [...routeIds]]];
}

/**
 * Layer id to insert route layers before: the first label layer after the basemap's last
 * non-label layer. Call it on the basemap's own layers (before adding any of ours). Routes then draw above all roads, bridges, buildings and boundaries,
 * but below the place and street name labels. Returns undefined (= top) if there are no labels.
 */
export function routeLayerBeforeId(layers: { id: string; type: string }[]): string | undefined {
  let lastNonSymbol = -1;
  layers.forEach((l, i) => {
    if (l.type !== "symbol") lastNonSymbol = i;
  });
  return layers[lastNonSymbol + 1]?.id;
}

function widthByZoom(atZoom10: number, atZoom16: number): ExpressionSpecification {
  return ["interpolate", ["linear"], ["zoom"], 10, atZoom10, 16, atZoom16];
}

function lineLayer(
  source: string,
  id: string,
  filter: FilterSpecification,
  width: ExpressionSpecification,
  opacity: number,
): LineLayerSpecification {
  return {
    id,
    type: "line",
    source,
    filter,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ["get", "color"], "line-width": width, "line-opacity": opacity },
  };
}

/** An agency's route layers, bottom to top. Add them in this order with the same `beforeId`. */
export function routeLayers(agencyId: string): LineLayerSpecification[] {
  const source = routesSourceId(agencyId);
  const ids = routeLayerIds(agencyId);
  return [
    lineLayer(source, ids.bus, TIER_FILTERS.bus, widthByZoom(1.2, 4), 0.75),
    lineLayer(source, ids.busCustom, TIER_FILTERS.busCustom, widthByZoom(2, 5.5), 0.9),
    lineLayer(source, ids.rail, TIER_FILTERS.rail, widthByZoom(2.8, 6.4), 0.95),
    lineLayer(source, ids.metroFerry, TIER_FILTERS.metroFerry, widthByZoom(2.8, 6.4), 0.95),
    // Selection isn't implemented yet: this layer starts empty. To select routes later, call
    // map.setFilter(ids.selected, selectedRoutesFilter(routeIds)) and adjust its paint.
    lineLayer(source, ids.selected, selectedRoutesFilter([]), widthByZoom(4, 9), 1),
  ];
}
