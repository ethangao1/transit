import { describe, expect, it } from "vitest";
import { routeLayerBeforeId } from "../app/components/routeLayers";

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
