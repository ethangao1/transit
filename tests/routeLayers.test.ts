import { featureFilter, type FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import {
  ROUTE_LAYER_IDS,
  ROUTE_LAYERS,
  routeLayerBeforeId,
  selectedRoutesFilter,
} from "../app/components/routeLayers";
import type { Mode } from "../lib/gtfs/types";

const layer = (id: string, type: string) => ({ id, type });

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
    skytrain: feature("30053", "skytrain", true),
    seabus: feature("6771", "ferry", true),
  };

  /** Ids of the layers whose filter matches the feature. */
  const layersFor = (f: (typeof routes)[keyof typeof routes], selected: string[] = []) =>
    ROUTE_LAYERS.filter((l) => {
      const filter = l.id === ROUTE_LAYER_IDS.selected ? selectedRoutesFilter(selected) : l.filter;
      return featureFilter(filter as FilterSpecification, `layers[${l.id}].filter`).filter({ zoom: 12 }, f);
    }).map((l) => l.id);

  it("orders layers bottom to top: bus, custom-colour bus, WCE, SkyTrain/SeaBus, selected", () => {
    expect(ROUTE_LAYERS.map((l) => l.id)).toEqual([
      ROUTE_LAYER_IDS.bus,
      ROUTE_LAYER_IDS.busCustom,
      ROUTE_LAYER_IDS.rail,
      ROUTE_LAYER_IDS.skytrainFerry,
      ROUTE_LAYER_IDS.selected,
    ]);
  });

  it("puts each route in exactly one tier when nothing is selected", () => {
    expect(layersFor(routes.regularBus)).toEqual([ROUTE_LAYER_IDS.bus]);
    expect(layersFor(routes.rapidBus)).toEqual([ROUTE_LAYER_IDS.busCustom]);
    expect(layersFor(routes.wce)).toEqual([ROUTE_LAYER_IDS.rail]);
    expect(layersFor(routes.skytrain)).toEqual([ROUTE_LAYER_IDS.skytrainFerry]);
    expect(layersFor(routes.seabus)).toEqual([ROUTE_LAYER_IDS.skytrainFerry]);
  });

  it("starts with an empty selected layer", () => {
    for (const f of Object.values(routes)) {
      expect(layersFor(f)).not.toContain(ROUTE_LAYER_IDS.selected);
    }
  });

  it("selectedRoutesFilter matches only the given route ids", () => {
    expect(layersFor(routes.regularBus, ["6612"])).toContain(ROUTE_LAYER_IDS.selected);
    expect(layersFor(routes.skytrain, ["6612"])).not.toContain(ROUTE_LAYER_IDS.selected);
  });
});
