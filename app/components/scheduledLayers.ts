import type { Feature, FeatureCollection, Point } from "geojson";
import type { SymbolLayerSpecification } from "maplibre-gl";
import type { Mode } from "@/lib/gtfs/types";
import type { ScheduledVehicle } from "@/lib/schedule/positions";
import { SCHEDULED_ICON_ID } from "./scheduledIcon";
import { mapFeatureId, VEHICLE_LABEL_MIN_ZOOM } from "./vehicleLayers";

// Scheduled vehicles (modes with no realtime data, e.g. SkyTrain, WCE, SeaBus), positions come from the schedule.

export { SCHEDULED_ICON_ID, SCHEDULED_ICON_PIXEL_RATIO, scheduledVehicleIcon } from "./scheduledIcon";

/** Source and layer ids of an agency's scheduled vehicles, e.g. "translink-scheduled-icons". */
export function scheduledIds(agencyId: string) {
  return {
    source: `${agencyId}-scheduled`,
    icons: `${agencyId}-scheduled-icons`,
    labels: `${agencyId}-scheduled-labels`,
  };
}

export interface ScheduledFeatureProperties {
  /** `${agencyId}:${tripId}`. */
  id: string;
  label: string;
  mode: Mode;
  /** Route colour. */
  color: string;
  /** Degrees clockwise from north. */
  bearing: number;
}

export function scheduledToGeoJson(
  agencyId: string,
  vehicles: readonly ScheduledVehicle[],
): FeatureCollection<Point, ScheduledFeatureProperties> {
  const features: Feature<Point, ScheduledFeatureProperties>[] = vehicles.map((v) => ({
    type: "Feature",
    id: mapFeatureId(agencyId, v.id),
    geometry: { type: "Point", coordinates: [v.lon, v.lat] },
    properties: { id: mapFeatureId(agencyId, v.id), label: v.label, mode: v.mode, color: v.color, bearing: v.bearing },
  }));
  return { type: "FeatureCollection", features };
}

export const EMPTY_SCHEDULED: FeatureCollection<Point, ScheduledFeatureProperties> = {
  type: "FeatureCollection",
  features: [],
};

/** An agency's scheduled-vehicle layers, bottom to top. They go below every realtime layer. */
export function scheduledLayers(agencyId: string): SymbolLayerSpecification[] {
  const ids = scheduledIds(agencyId);
  return [
    {
      id: ids.icons,
      type: "symbol",
      source: ids.source,
      layout: {
        "icon-image": SCHEDULED_ICON_ID,
        "icon-rotate": ["get", "bearing"],
        "icon-rotation-alignment": "map",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.72, 14, 1.2, 17, 1.8],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      paint: { "icon-color": ["get", "color"], "icon-halo-color": "#ffffff", "icon-halo-width": 3 },
    },
    {
      id: ids.labels,
      type: "symbol",
      source: ids.source,
      minzoom: VEHICLE_LABEL_MIN_ZOOM,
      layout: {
        "text-field": ["get", "label"],
        // Must be a font the basemap's glyph server has (OpenFreeMap liberty uses Noto Sans).
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-offset": [0, 1.6],
        "text-anchor": "top",
        "text-allow-overlap": false,
      },
      paint: { "text-color": "#111111", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
    },
  ];
}
