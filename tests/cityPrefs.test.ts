import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import type { FilterSpecification } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { mountAgencyLayers, type MountHost } from "../app/components/agencyMapLayers";
import { parseEnabledCities, serializeEnabledCities, shownModes } from "../app/components/cityPrefs";
import { ANCHOR_LAYERS } from "../app/components/layerOrder";
import { routeTierFilters, tierFilterForModes } from "../app/components/routeLayers";
import type { Mode } from "../lib/gtfs/types";

const IDS = ["translink", "ttc"];

describe("parseEnabledCities", () => {
  it("turns every city on when nothing is stored", () => {
    expect(parseEnabledCities(null, IDS)).toEqual(new Set(IDS));
    expect(parseEnabledCities("", IDS)).toEqual(new Set(IDS));
  });

  it("turns off the stored disabled cities", () => {
    expect(parseEnabledCities('{"version":1,"disabled":["ttc"]}', IDS)).toEqual(new Set(["translink"]));
    expect(parseEnabledCities('{"version":1,"disabled":["ttc","translink"]}', IDS)).toEqual(new Set());
  });

  it("ignores bad JSON and wrong shapes", () => {
    for (const raw of ["{", "null", "[]", '"ttc"', '{"disabled":"ttc"}', '{"disabled":[1,null]}']) {
      expect(parseEnabledCities(raw, IDS)).toEqual(new Set(IDS));
    }
  });

  it("ignores unknown ids and turns on agencies added later", () => {
    expect(parseEnabledCities('{"version":1,"disabled":["nope"]}', IDS)).toEqual(new Set(IDS));
    // Saved when only TransLink existed (and was on): a newly added agency defaults to on.
    expect(parseEnabledCities('{"version":1,"disabled":[]}', [...IDS, "stm"])).toEqual(new Set([...IDS, "stm"]));
  });

  it("round-trips through serializeEnabledCities", () => {
    const enabled = new Set(["ttc"]);
    expect(parseEnabledCities(serializeEnabledCities(enabled, IDS), IDS)).toEqual(enabled);
  });
});

describe("per-agency mode filters", () => {
  const route = (mode: Mode) => ({ type: "LineString" as const, properties: { mode, hasCustomColor: true } });
  const matches = (filter: FilterSpecification, mode: Mode) =>
    featureFilter(filter, "layers[x].filter").filter({ zoom: 12 }, route(mode));

  it("needs no filter when every mode of the agency is shown", () => {
    expect(shownModes(["bus", "metro", "tram"], new Set<Mode>(["bus", "metro", "tram"]))).toBeNull();
    // Modes the agency doesn't have don't matter.
    expect(shownModes(["bus"], new Set<Mode>(["bus", "ferry"]))).toBeNull();
  });

  it("lists only the agency's own visible modes", () => {
    expect(shownModes(["bus", "metro", "tram"], new Set<Mode>(["bus", "ferry"]))).toEqual(["bus"]);
    expect(shownModes(["bus", "metro"], new Set<Mode>())).toEqual([]);
  });

  it("apply to one agency's layers only", () => {
    const ttcTram = routeTierFilters("ttc").find(([id]) => id === "ttc-routes-metro-ferry")![1];
    const tlMetro = routeTierFilters("translink").find(([id]) => id === "translink-routes-metro-ferry")![1];
    const ttcFilter = tierFilterForModes(ttcTram, shownModes(["bus", "metro", "tram"], new Set<Mode>(["bus", "metro"])));
    expect(matches(ttcFilter, "tram")).toBe(false);
    expect(matches(ttcFilter, "metro")).toBe(true);
    // TransLink keeps its unfiltered base filter.
    expect(tierFilterForModes(tlMetro, shownModes(["bus", "metro"], new Set<Mode>(["bus", "metro"])))).toBe(tlMetro);
  });
});

describe("turning a city off", () => {
  function mockMap() {
    const layers: string[] = [];
    const sources = new Set<string>();
    const listeners = new Map<string, number>();
    const key = (type: string, layer: string) => `${type}:${layer}`;
    const map: MountHost = {
      addSource: vi.fn((id: string) => void sources.add(id)),
      removeSource: vi.fn((id: string) => void sources.delete(id)),
      getSource: (id: string) => (sources.has(id) ? {} : undefined),
      addLayer: vi.fn((layer: { id: string }, beforeId?: string) => {
        const i = beforeId === undefined ? -1 : layers.indexOf(beforeId);
        if (i < 0) layers.push(layer.id);
        else layers.splice(i, 0, layer.id);
      }),
      removeLayer: vi.fn((id: string) => void layers.splice(layers.indexOf(id), 1)),
      getLayer: (id: string) => (layers.includes(id) ? {} : undefined),
      on: (type, layer) => void listeners.set(key(type, layer), (listeners.get(key(type, layer)) ?? 0) + 1),
      off: (type, layer) => void listeners.set(key(type, layer), (listeners.get(key(type, layer)) ?? 0) - 1),
      getCanvas: () => ({ style: { cursor: "" } }),
    };
    for (const layer of ANCHOR_LAYERS) map.addLayer(layer);
    return { map, layers, sources, listeners };
  }

  const options = { agencyId: "ttc", publicUrl: "/gtfs/ttc", routesBeforeId: undefined, hasRealtime: true, hasSchedule: true };

  it("removes its layers, sources and hover listeners", () => {
    const { map, layers, sources, listeners } = mockMap();
    const unmount = mountAgencyLayers(map, options);
    expect(layers.some((l) => l.startsWith("ttc-"))).toBe(true);
    expect(sources.size).toBe(3);
    expect([...listeners.values()].every((n) => n === 1)).toBe(true);

    unmount();
    expect(layers).toEqual(ANCHOR_LAYERS.map((l) => l.id));
    expect(sources.size).toBe(0);
    expect([...listeners.values()].every((n) => n === 0)).toBe(true);
  });

  it("doesn't throw when the map was already removed", () => {
    const { map } = mockMap();
    const unmount = mountAgencyLayers(map, options);
    map.getLayer = () => {
      throw new Error("map removed");
    };
    expect(unmount).not.toThrow();
  });
});
