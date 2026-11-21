import type { Feature, FeatureCollection, Point } from "geojson";
import type { CircleLayerSpecification, FilterSpecification, SymbolLayerSpecification } from "maplibre-gl";
import type { Mode } from "@/lib/gtfs/types";
import type { Vehicle } from "@/lib/realtime/types";

/** Zoom at which bus and train route labels appear. */
export const VEHICLE_LABEL_MIN_ZOOM = 12;

export const VEHICLES_SOURCE_ID = "vehicles";

export const VEHICLE_LAYER_IDS = { dots: "vehicles-dots", labels: "vehicles-labels" } as const;

export interface VehicleFeatureProperties {
  id: string;
  routeShortName: string;
  mode: Mode | "unknown";
  color: string;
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

/** Vehicles as GeoJSON points. Full details stay in the Vehicle list (looked up by id on click). */
export function vehiclesToGeoJson(vehicles: readonly Vehicle[]): FeatureCollection<Point, VehicleFeatureProperties> {
  const features: Feature<Point, VehicleFeatureProperties>[] = vehicles.map((v) => ({
    type: "Feature",
    id: v.id,
    geometry: { type: "Point", coordinates: [v.lon, v.lat] },
    properties: {
      id: v.id,
      routeShortName: v.routeShortName ?? v.routeId ?? "?",
      mode: v.mode ?? "unknown",
      color: delayColor(v),
    },
  }));
  return { type: "FeatureCollection", features };
}

export const EMPTY_VEHICLES = vehiclesToGeoJson([]);

/**
 * Vehicle filter when only `visibleModes` are shown (null = all). Vehicles whose route isn't in
 * the static data ("unknown" mode) stay visible, since no toggle covers them.
 */
export function vehicleFilterForModes(visibleModes: readonly Mode[] | null): FilterSpecification | null {
  if (visibleModes === null) return null;
  return ["any", ["==", ["get", "mode"], "unknown"], ["in", ["get", "mode"], ["literal", [...visibleModes]]]];
}

/** Vehicle layers, bottom to top. Added after everything else, so they draw over routes and labels. */
export const VEHICLE_LAYERS: (CircleLayerSpecification | SymbolLayerSpecification)[] = [
  {
    id: VEHICLE_LAYER_IDS.dots,
    type: "circle",
    source: VEHICLES_SOURCE_ID,
    paint: {
      "circle-color": ["get", "color"],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 14, 7, 17, 10],
      "circle-stroke-color": "#000000",
      "circle-stroke-width": 1.5,
    },
  },
  {
    id: VEHICLE_LAYER_IDS.labels,
    type: "symbol",
    source: VEHICLES_SOURCE_ID,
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
