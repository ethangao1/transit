import { featureFilter, type FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import {
  routeLayerIds,
  routeLayers,
  routeTierFilters,
  routeLayerBeforeId,
  selectedRoutesFilter,
  tierFilterForModes,
} from "../app/components/routeLayers";
import { vehicleFilterForModes } from "../app/components/vehicleLayers";
import type { Mode } from "../lib/gtfs/types";

const layer = (id: string, type: string) => ({ id, type });


const ROUTE_LAYER_IDS = routeLayerIds("translink");
const ROUTE_LAYERS = routeLayers("translink");
const ROUTE_TIER_FILTERS = routeTierFilters("translink");

describe("routeLayerBeforeId", () => {
  it("skips label layers that sit between roads and bridges", () => {
    const layers = [
      layer("background", "background"),
      layer("road_minor", "line"),
      layer("road_one_way_arrow", "symbol"),
      layer("bridge_street", "line"),
      layer("building-3d", "fill-extrusion"),
      layer("water_name", "symbol"),
      layer("label_city", "symbol"),
    ];
    expect(routeLayerBeforeId(layers)).toBe("water_name");
  });

  it("returns undefined (top of the map) when the style has no trailing labels", () => {
    expect(routeLayerBeforeId([layer("background", "background"), layer("road", "line")])).toBeUndefined();
    expect(routeLayerBeforeId([])).toBeUndefined();
  });
});

describe("route layer tiers", () => {
  const feature = (routeId: string, mode: Mode, hasCustomColor: boolean) => ({
    type: "LineString" as const,
    properties: { routeId, mode, hasCustomColor, color: "#000000" },
  });
  const routes = {
    regularBus: feature("6612", "bus", false),
    rapidBus: feature("37807", "bus", true),
    wce: feature("6770", "rail", true),
    metro: feature("30053", "metro", true),
    seabus: feature("6771", "ferry", true),
    streetcar: feature("504", "tram", true),
    other: feature("x", "other", false),
  };

  /** Ids of the layers whose filter matches the feature. */
  const layersFor = (f: (typeof routes)[keyof typeof routes], selected: string[] = []) =>
    ROUTE_LAYERS.filter((l) => {
      const filter = l.id === ROUTE_LAYER_IDS.selected ? selectedRoutesFilter(selected) : l.filter;
      return featureFilter(filter as FilterSpecification, `layers[${l.id}].filter`).filter({ zoom: 12 }, f);
    }).map((l) => l.id);

  it("orders layers bottom to top: bus, custom-colour bus, rail, metro/tram/ferry, selected", () => {
    expect(ROUTE_LAYERS.map((l) => l.id)).toEqual([
      ROUTE_LAYER_IDS.bus,
      ROUTE_LAYER_IDS.busCustom,
      ROUTE_LAYER_IDS.rail,
      ROUTE_LAYER_IDS.metroFerry,
      ROUTE_LAYER_IDS.selected,
    ]);
  });

  it("puts each route in exactly one tier when nothing is selected", () => {
    expect(layersFor(routes.regularBus)).toEqual([ROUTE_LAYER_IDS.bus]);
    expect(layersFor(routes.rapidBus)).toEqual([ROUTE_LAYER_IDS.busCustom]);
    expect(layersFor(routes.wce)).toEqual([ROUTE_LAYER_IDS.rail]);
    expect(layersFor(routes.metro)).toEqual([ROUTE_LAYER_IDS.metroFerry]);
    expect(layersFor(routes.seabus)).toEqual([ROUTE_LAYER_IDS.metroFerry]);
    expect(layersFor(routes.streetcar)).toEqual([ROUTE_LAYER_IDS.metroFerry]);
    expect(layersFor(routes.other)).toEqual([ROUTE_LAYER_IDS.bus]);
  });

  it("starts with an empty selected layer", () => {
    for (const f of Object.values(routes)) {
      expect(layersFor(f)).not.toContain(ROUTE_LAYER_IDS.selected);
    }
  });

  it("tierFilterForModes hides routes whose mode is off and keeps the tier split", () => {
    const tier = (id: string) => ROUTE_TIER_FILTERS.find(([layerId]) => layerId === id)![1];
    const matches = (filter: FilterSpecification, f: (typeof routes)[keyof typeof routes]) =>
      featureFilter(filter, "layers[x].filter").filter({ zoom: 12 }, f);

    const noBus = tierFilterForModes(tier(ROUTE_LAYER_IDS.bus), ["metro", "ferry", "rail"]);
    expect(matches(noBus, routes.regularBus)).toBe(false);
    const busOnly = tierFilterForModes(tier(ROUTE_LAYER_IDS.bus), ["bus"]);
    expect(matches(busOnly, routes.regularBus)).toBe(true);
    expect(matches(busOnly, routes.rapidBus)).toBe(false); // still its own tier
    expect(matches(tierFilterForModes(tier(ROUTE_LAYER_IDS.metroFerry), ["ferry"]), routes.metro)).toBe(false);
    expect(matches(tierFilterForModes(tier(ROUTE_LAYER_IDS.metroFerry), ["ferry"]), routes.seabus)).toBe(true);
    expect(matches(tierFilterForModes(tier(ROUTE_LAYER_IDS.rail), []), routes.wce)).toBe(false);
  });

  it("tierFilterForModes(null) returns the base filter unchanged", () => {
    for (const [, base] of ROUTE_TIER_FILTERS) expect(tierFilterForModes(base, null)).toBe(base);
    expect(ROUTE_TIER_FILTERS.map(([id]) => id)).not.toContain(ROUTE_LAYER_IDS.selected);
  });

  it("selectedRoutesFilter matches only the given route ids", () => {
    expect(layersFor(routes.regularBus, ["6612"])).toContain(ROUTE_LAYER_IDS.selected);
    expect(layersFor(routes.metro, ["6612"])).not.toContain(ROUTE_LAYER_IDS.selected);
  });
});

describe("vehicleFilterForModes", () => {
  const point = (mode: string) => ({ type: "Point" as const, properties: { mode } });
  const matches = (filter: FilterSpecification, mode: string) =>
    featureFilter(filter, "layers[v].filter").filter({ zoom: 12 }, point(mode));

  it("returns null (no filter) when all modes are shown", () => {
    expect(vehicleFilterForModes(null)).toBeNull();
  });

  it("hides vehicles of hidden modes but always shows unknown-route vehicles", () => {
    const filter = vehicleFilterForModes(["metro"])!;
    expect(matches(filter, "bus")).toBe(false);
    expect(matches(filter, "metro")).toBe(true);
    expect(matches(filter, "unknown")).toBe(true);
    expect(matches(vehicleFilterForModes([])!, "bus")).toBe(false);
  });
});
