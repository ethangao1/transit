import type { Feature, FeatureCollection, Point } from "geojson";
import type { SymbolLayerSpecification } from "maplibre-gl";
import type { Mode } from "@/lib/gtfs/types";
import type { ScheduledVehicle } from "@/lib/schedule/positions";
import { mapFeatureId, VEHICLE_LABEL_MIN_ZOOM } from "./vehicleLayers";

// Scheduled vehicles (modes with no realtime data, e.g. SkyTrain, WCE, SeaBus), positions come from the schedule.

/** Shared by every agency; added to the map once. */
export const SCHEDULED_ICON_ID = "scheduled-vehicle";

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

/** Icon pixel ratio: the image is drawn at 2× for sharp edges on high-DPI screens. */
export const SCHEDULED_ICON_PIXEL_RATIO = 2;

/**
 * SDF image of a rounded rectangle pointing up (north), so `icon-rotate` = bearing turns it
 * along the track and `icon-color` fills it with the route colour. MapLibre reads SDF alpha
 * as distance: 192 is the edge, 32 per pixel (its SDF_PX = 8 with a 0.75 cutoff), and the
 * padding leaves room for the halo.
 */
export function scheduledVehicleIcon(): { width: number; height: number; data: Uint8ClampedArray } {
  const r = SCHEDULED_ICON_PIXEL_RATIO;
  const halfW = 3.5 * r; // 7 × 18 px rectangle at 1×
  const halfH = 9 * r;
  const corner = 1.5 * r;
  const pad = 12;
  const width = Math.ceil(halfW * 2 + pad * 2);
  const height = Math.ceil(halfH * 2 + pad * 2);
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Signed distance to a rounded rectangle (negative inside).
      const qx = Math.abs(x + 0.5 - cx) - (halfW - corner);
      const qy = Math.abs(y + 0.5 - cy) - (halfH - corner);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = 192 - 32 * outside;
    }
  }
  return { width, height, data };
}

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
