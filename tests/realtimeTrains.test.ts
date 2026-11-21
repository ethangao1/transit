import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import type { FilterSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { clickableLayerIds } from "../app/components/agencyMapLayers";
import { SCHEDULED_ICON_ID } from "../app/components/scheduledLayers";
import {
  vehicleFilterForModes,
  vehicleIds,
  vehicleLayerFilters,
  vehicleLayers,
  vehiclesToGeoJson,
  withModeFilter,
} from "../app/components/vehicleLayers";
import type { Vehicle } from "../lib/realtime/types";

const ids = vehicleIds("ttc");
const point = (mode: string) => ({ type: "Point" as const, properties: { mode } });
const matches = (filter: FilterSpecification | null, mode: string) =>
  filter === null || featureFilter(filter, "layers[v].filter").filter({ zoom: 12 }, point(mode));
const layer = (id: string) => vehicleLayers("ttc").find((l) => l.id === id)!;

describe("realtime layers split by mode", () => {
  it("draw buses (and unknown routes) as circles", () => {
    const dots = layer(ids.dots);
    expect(dots.type).toBe("circle");
    for (const mode of ["bus", "unknown"]) expect(matches(dots.filter as FilterSpecification, mode)).toBe(true);
    for (const mode of ["metro", "tram", "rail", "ferry", "other"]) {
      expect(matches(dots.filter as FilterSpecification, mode)).toBe(false);
    }
  });

  it("draw other modes as the rectangle, delay-coloured and rotated by bearing", () => {
    const icons = layer(ids.icons);
    expect(icons.type).toBe("symbol");
    for (const mode of ["metro", "tram", "rail", "ferry", "other"]) {
      expect(matches(icons.filter as FilterSpecification, mode)).toBe(true);
    }
    expect(matches(icons.filter as FilterSpecification, "bus")).toBe(false);
    if (icons.type !== "symbol") return;
    expect(icons.layout?.["icon-image"]).toBe(SCHEDULED_ICON_ID);
    expect(icons.paint?.["icon-color"]).toEqual(["get", "color"]);
    // Missing bearing → 0 (north).
    expect(icons.layout?.["icon-rotate"]).toEqual(["coalesce", ["get", "bearing"], 0]);
  });

  it("put the rectangles below the circles, with labels on top", () => {
    expect(vehicleLayers("ttc").map((l) => l.id)).toEqual([ids.icons, ids.dots, ids.labels]);
  });

  it("make both shapes clickable", () => {
    expect(clickableLayerIds({ agencyId: "ttc", hasRealtime: true, hasSchedule: false })).toEqual([ids.dots, ids.icons]);
  });
});

describe("vehiclesToGeoJson bearing", () => {
  const base = { id: "4401", lat: 43.65, lon: -79.38, mode: "tram", routeShortName: "504", delaySec: 60 } as Vehicle;

  it("includes the bearing, or null when the feed has none", () => {
    expect(vehiclesToGeoJson("ttc", [{ ...base, bearing: 270 }]).features[0].properties.bearing).toBe(270);
    expect(vehiclesToGeoJson("ttc", [{ ...base, bearing: null }]).features[0].properties.bearing).toBeNull();
  });
});

describe("mode filters cover both realtime shapes", () => {
  it("keep each layer's split and hide modes that are off", () => {
    const busOnly = vehicleFilterForModes(["bus"]);
    const filters = Object.fromEntries(vehicleLayerFilters("ttc").map(([id, base]) => [id, withModeFilter(base, busOnly)]));
    expect(matches(filters[ids.dots], "bus")).toBe(true);
    expect(matches(filters[ids.icons], "tram")).toBe(false);
    expect(matches(filters[ids.labels], "tram")).toBe(false);
    expect(matches(filters[ids.labels], "bus")).toBe(true);

    const tramOnly = vehicleFilterForModes(["tram"]);
    const tram = Object.fromEntries(vehicleLayerFilters("ttc").map(([id, base]) => [id, withModeFilter(base, tramOnly)]));
    expect(matches(tram[ids.icons], "tram")).toBe(true);
    expect(matches(tram[ids.dots], "bus")).toBe(false);
    expect(matches(tram[ids.dots], "unknown")).toBe(true); // unknown routes always show
  });

  it("leave the base filter alone when every mode is shown", () => {
    for (const [, base] of vehicleLayerFilters("ttc")) expect(withModeFilter(base, null)).toBe(base);
  });
});
