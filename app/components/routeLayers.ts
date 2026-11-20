import type { ExpressionSpecification, FilterSpecification, LineLayerSpecification } from "maplibre-gl";
import type { Mode } from "@/lib/gtfs/types";

/** Display names for mode toggles. */
export const MODE_LABELS: Record<Mode, string> = {
  bus: "Bus",
  skytrain: "SkyTrain",
  rail: "West Coast Express",
  ferry: "SeaBus",
  other: "Other",
};

/** Toggle order. */
export const MODE_ORDER: readonly Mode[] = ["bus", "skytrain", "ferry", "rail", "other"];

export const ROUTES_SOURCE_ID = "routes";
export const ROUTES_URL = "/gtfs/routes.geojson";

/**
 * Route layer tiers, bottom to top. Each tier is its own MapLibre layer, so the draw order
 * is fixed by the layer order regardless of feature order in the GeoJSON.
 */
export const ROUTE_LAYER_IDS = {
  bus: "routes-bus", // regular buses (default colour)
  busCustom: "routes-bus-custom", // buses with their own colour (RapidBus, 99 B-Line)
  rail: "routes-rail", // West Coast Express
  skytrainFerry: "routes-skytrain-ferry", // SkyTrain and SeaBus
  selected: "routes-selected", // currently selected route(s), always on top
} as const;

const mode: ExpressionSpecification = ["get", "mode"];
const isBus: ExpressionSpecification = ["==", mode, "bus"];
const hasCustomColor: ExpressionSpecification = ["==", ["get", "hasCustomColor"], true];

type TierKey = Exclude<keyof typeof ROUTE_LAYER_IDS, "selected">;

/** Tier filters. "other" (no such routes today) falls in with regular buses. */
const TIER_FILTERS: Record<TierKey, FilterSpecification> = {
  bus: ["any", ["all", isBus, ["!", hasCustomColor]], ["==", mode, "other"]],
  busCustom: ["all", isBus, hasCustomColor],
  rail: ["==", mode, "rail"],
  skytrainFerry: ["in", mode, ["literal", ["skytrain", "ferry"]]],
};

/** Route tier layer ids with their base filters (excludes the selected layer). */
export const ROUTE_TIER_FILTERS: [string, FilterSpecification][] = (
  Object.keys(TIER_FILTERS) as TierKey[]
).map((key) => [ROUTE_LAYER_IDS[key], TIER_FILTERS[key]]);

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
 * non-label layer. Routes then draw above all roads, bridges, buildings and boundaries,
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
  id: string,
  filter: FilterSpecification,
  width: ExpressionSpecification,
  opacity: number,
): LineLayerSpecification {
  return {
    id,
    type: "line",
    source: ROUTES_SOURCE_ID,
    filter,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ["get", "color"], "line-width": width, "line-opacity": opacity },
  };
}

/** All route layers, bottom to top. Add them in this order with the same `beforeId`. */
export const ROUTE_LAYERS: LineLayerSpecification[] = [
  lineLayer(ROUTE_LAYER_IDS.bus, TIER_FILTERS.bus, widthByZoom(1.2, 4), 0.75),
  lineLayer(ROUTE_LAYER_IDS.busCustom, TIER_FILTERS.busCustom, widthByZoom(2, 5.5), 0.9),
  lineLayer(ROUTE_LAYER_IDS.rail, TIER_FILTERS.rail, widthByZoom(2.8, 6.4), 0.95),
  lineLayer(ROUTE_LAYER_IDS.skytrainFerry, TIER_FILTERS.skytrainFerry, widthByZoom(2.8, 6.4), 0.95),
  // Selection isn't implemented yet: this layer starts empty. To select routes later, call
  // map.setFilter(ROUTE_LAYER_IDS.selected, selectedRoutesFilter(ids)) and adjust its paint.
  lineLayer(ROUTE_LAYER_IDS.selected, selectedRoutesFilter([]), widthByZoom(4, 9), 1),
];
