import type { Feature, FeatureCollection, Point } from "geojson";
import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  FilterSpecification,
  SymbolLayerSpecification,
} from "maplibre-gl";
import type { Mode } from "@/lib/gtfs/types";
import type { Vehicle } from "@/lib/realtime/types";
import { SCHEDULED_ICON_ID } from "./scheduledIcon";

/** Zoom at which bus and train route labels appear. */
export const VEHICLE_LABEL_MIN_ZOOM = 12;

/** Source and layer ids of an agency's realtime vehicles, e.g. "ttc-vehicles-dots". */
export function vehicleIds(agencyId: string) {
  return {
    source: `${agencyId}-vehicles`,
    dots: `${agencyId}-vehicles-dots`,
    icons: `${agencyId}-vehicles-icons`,
    labels: `${agencyId}-vehicles-labels`,
  };
}

/** Map feature id of a vehicle: `${agencyId}:${id}`, because ids collide across agencies. */
export function mapFeatureId(agencyId: string, id: string): string {
  return `${agencyId}:${id}`;
}

export interface VehicleFeatureProperties {
  /** `${agencyId}:${vehicleId}`. */
  id: string;
  routeShortName: string;
  mode: Mode | "unknown";
  /** Delay colour. */
  color: string;
  /** Degrees clockwise from north; null when the feed doesn't send it (icons then point north). */
  bearing: number | null;
}

const FALLBACK_COLOR = "#666666";
const DELAY_15_COLOR = "#FF0010";
const DELAY_10_COLOR = "#EF9000";
const DELAY_5_COLOR = "#FFE000";
const DELAY_2_COLOR = "#90B000";
const ON_TIME_COLOR = "#00C560";
const EARLY_COLOR = "#0080FF";

function delayColor(vehicle: Vehicle): string {
  if (vehicle.delaySec == null) {
    return FALLBACK_COLOR;
  }
  if (vehicle.delaySec >= 15 * 60) {
    return DELAY_15_COLOR;
  }
  if (vehicle.delaySec >= 10 * 60) {
    return DELAY_10_COLOR;
  }
  if (vehicle.delaySec >= 300) {
    return DELAY_5_COLOR;
  }
  if (vehicle.delaySec >= 120) {
    return DELAY_2_COLOR;
  }
  if (vehicle.delaySec <= -120) {
    return EARLY_COLOR;
  }
  return ON_TIME_COLOR;
}

/**
 * An agency's vehicles as GeoJSON points with namespaced ids. Full details stay in the Vehicle
 * list (looked up by id on click).
 */
export function vehiclesToGeoJson(
  agencyId: string,
  vehicles: readonly Vehicle[],
): FeatureCollection<Point, VehicleFeatureProperties> {
  const features: Feature<Point, VehicleFeatureProperties>[] = vehicles.map((v) => ({
    type: "Feature",
    id: mapFeatureId(agencyId, v.id),
    geometry: { type: "Point", coordinates: [v.lon, v.lat] },
    properties: {
      id: mapFeatureId(agencyId, v.id),
      routeShortName: v.routeShortName ?? v.routeId ?? "?",
      mode: v.mode ?? "unknown",
      color: delayColor(v),
      bearing: v.bearing,
    },
  }));
  return { type: "FeatureCollection", features };
}

export const EMPTY_VEHICLES: FeatureCollection<Point, VehicleFeatureProperties> = {
  type: "FeatureCollection",
  features: [],
};

/**
 * Vehicle filter when only `visibleModes` are shown (null = all). Vehicles whose route isn't in
 * the static data ("unknown" mode) stay visible, since no toggle covers them.
 */
export function vehicleFilterForModes(visibleModes: readonly Mode[] | null): FilterSpecification | null {
  if (visibleModes === null) return null;
  return ["any", ["==", ["get", "mode"], "unknown"], ["in", ["get", "mode"], ["literal", [...visibleModes]]]];
}

const mode: ExpressionSpecification = ["get", "mode"];
/** Buses (and vehicles on routes missing from the static data) are circles. */
const IS_DOT: ExpressionSpecification = ["in", mode, ["literal", ["bus", "unknown"]]];
/** Other modes (metro, tram, rail, ferry, other) are rotated rectangles. */
const IS_ICON: ExpressionSpecification = ["!", IS_DOT];

/** Combines a layer's base filter with the mode filter (either may be null). */
export function withModeFilter(
  base: FilterSpecification | null,
  modes: FilterSpecification | null,
): FilterSpecification | null {
  if (!base) return modes;
  if (!modes) return base;
  return ["all", base as ExpressionSpecification, modes as ExpressionSpecification];
}

/** Each realtime layer's base filter, to combine with the mode filter via withModeFilter. */
export function vehicleLayerFilters(agencyId: string): [string, FilterSpecification | null][] {
  return vehicleLayers(agencyId).map((l) => [l.id, (l.filter as FilterSpecification | undefined) ?? null]);
}

/**
 * An agency's realtime vehicle layers, bottom to top. They draw over routes and labels.
 * Trains, streetcars and ferries use the scheduled-vehicle rectangle filled with the delay
 * colour and rotated by bearing; buses stay circles.
 */
export function vehicleLayers(agencyId: string): (CircleLayerSpecification | SymbolLayerSpecification)[] {
  const ids = vehicleIds(agencyId);
  return [
    {
      id: ids.icons,
      type: "symbol",
      source: ids.source,
      filter: IS_ICON,
      layout: {
        "icon-image": SCHEDULED_ICON_ID,
        "icon-rotate": ["coalesce", ["get", "bearing"], 0],
        "icon-rotation-alignment": "map",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.72, 14, 1.2, 17, 1.8],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      // Black outline, like the bus circles' stroke.
      paint: { "icon-color": ["get", "color"], "icon-halo-color": "#000000", "icon-halo-width": 1.5 },
    },
    {
      id: ids.dots,
      type: "circle",
      source: ids.source,
      filter: IS_DOT,
      paint: {
        "circle-color": ["get", "color"],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 14, 7, 17, 10],
        "circle-stroke-color": "#000000",
        "circle-stroke-width": 1.5,
      },
    },
    {
      id: ids.labels,
      type: "symbol",
      source: ids.source,
      minzoom: VEHICLE_LABEL_MIN_ZOOM,
      layout: {
        "text-field": ["get", "routeShortName"],
        // Must be a font the basemap's glyph server has (OpenFreeMap liberty uses Noto Sans).
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-offset": [0, 1.3],
        "text-anchor": "top",
        "text-allow-overlap": false,
      },
      paint: { "text-color": "#111111", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
    },
  ];
}
