import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DataNotice from "../app/components/DataNotice";
import {
  addAgencyLayers,
  agencyLayerIds,
  agencySourceIds,
  removeAgencyLayers,
  type LayerHost,
} from "../app/components/agencyMapLayers";
import { ANCHOR_IDS, ANCHOR_LAYERS } from "../app/components/layerOrder";
import { routeLayerIds, routesSourceId } from "../app/components/routeLayers";
import { scheduledIds, scheduledToGeoJson } from "../app/components/scheduledLayers";
import { vehicleIds, vehiclesToGeoJson } from "../app/components/vehicleLayers";
import { AGENCIES } from "../lib/agencies";
import { TRANSLINK_NOTICE, TTC_LICENCE_URL, TTC_NOTICE } from "../lib/attribution";
import type { Vehicle } from "../lib/realtime/types";

/** Fake map that keeps the layer order the way MapLibre does (insert before `beforeId`, else top). */
class FakeMap implements LayerHost {
  layers: string[] = [];
  sources = new Set<string>();
  addSource(id: string) {
    if (this.sources.has(id)) throw new Error(`duplicate source ${id}`);
    this.sources.add(id);
  }
  removeSource(id: string) {
    // MapLibre refuses to remove a source that layers still use (our layer ids extend the source id).
    const users = this.layers.filter((l) => l.startsWith(`${id}-`));
    if (users.length > 0) throw new Error(`source ${id} still in use by ${users.join(", ")}`);
    this.sources.delete(id);
  }
  getSource(id: string) {
    return this.sources.has(id) ? {} : undefined;
  }
  addLayer(layer: { id: string }, beforeId?: string) {
    if (this.layers.includes(layer.id)) throw new Error(`duplicate layer ${layer.id}`);
    const i = beforeId === undefined ? -1 : this.layers.indexOf(beforeId);
    if (beforeId !== undefined && i < 0) throw new Error(`missing beforeId ${beforeId}`);
    if (i < 0) this.layers.push(layer.id);
    else this.layers.splice(i, 0, layer.id);
  }
  removeLayer(id: string) {
    this.layers = this.layers.filter((l) => l !== id);
  }
  getLayer(id: string) {
    return this.layers.includes(id) ? {} : undefined;
  }
}

/** Basemap: a few non-label layers, then labels; plus our anchors on top. */
function mapWithBasemap() {
  const map = new FakeMap();
  for (const id of ["background", "water", "road", "building"]) map.addLayer({ id });
  for (const id of ["label-street", "label-place"]) map.addLayer({ id });
  for (const layer of ANCHOR_LAYERS) map.addLayer(layer);
  return map;
}

const options = (agencyId: string) => ({
  agencyId,
  publicUrl: `/gtfs/${agencyId}`,
  routesBeforeId: "label-street",
  hasRealtime: true,
  hasSchedule: true,
});

describe("per-agency layer ids", () => {
  it("are unique across agencies", () => {
    const layerIds = AGENCIES.flatMap((a) => agencyLayerIds(a.id));
    const sourceIds = AGENCIES.flatMap((a) => agencySourceIds(a.id));
    expect(new Set(layerIds).size).toBe(layerIds.length);
    expect(new Set(sourceIds).size).toBe(sourceIds.length);
    expect(routeLayerIds("translink").bus).toBe("translink-routes-bus");
    expect(vehicleIds("ttc").dots).toBe("ttc-vehicles-dots");
    expect(scheduledIds("ttc").source).toBe("ttc-scheduled");
    expect(routesSourceId("ttc")).toBe("ttc-routes");
  });
});

describe("namespaced GeoJSON ids", () => {
  const vehicle = { id: "10", lat: 1, lon: 2, routeShortName: "10", routeId: "10", mode: "bus", delaySec: 0 } as Vehicle;

  it("prefix vehicle ids with the agency, so the same id in two agencies differs", () => {
    const a = vehiclesToGeoJson("translink", [vehicle]).features[0];
    const b = vehiclesToGeoJson("ttc", [vehicle]).features[0];
    expect(a.id).toBe("translink:10");
    expect(a.properties.id).toBe("translink:10");
    expect(b.id).toBe("ttc:10");
  });

  it("prefix scheduled trip ids with the agency", () => {
    const train = { id: "T1", lon: 0, lat: 0, label: "Line 1", mode: "metro", color: "#000000", bearing: 0 };
    const f = scheduledToGeoJson("ttc", [train as never]).features[0];
    expect(f.id).toBe("ttc:T1");
    expect(f.properties.id).toBe("ttc:T1");
  });
});

describe("layer order across agencies", () => {
  const groups = (map: FakeMap, agencyId: string) => ({
    routes: map.layers.filter((l) => l.startsWith(`${agencyId}-routes`)),
    scheduled: map.layers.filter((l) => l.startsWith(`${agencyId}-scheduled`)),
    realtime: map.layers.filter((l) => l.startsWith(`${agencyId}-vehicles`)),
  });
  const pos = (map: FakeMap, id: string) => map.layers.indexOf(id);

  for (const order of [
    ["translink", "ttc"],
    ["ttc", "translink"],
  ]) {
    it(`keeps routes < labels < scheduled < realtime when added ${order.join(" then ")}`, () => {
      const map = mapWithBasemap();
      for (const id of order) addAgencyLayers(map, options(id));
      const allRoutes = [...groups(map, "translink").routes, ...groups(map, "ttc").routes];
      const allScheduled = [...groups(map, "translink").scheduled, ...groups(map, "ttc").scheduled];
      const allRealtime = [...groups(map, "translink").realtime, ...groups(map, "ttc").realtime];
      const maxOf = (ids: string[]) => Math.max(...ids.map((id) => pos(map, id)));
      const minOf = (ids: string[]) => Math.min(...ids.map((id) => pos(map, id)));
      expect(minOf(allRoutes)).toBeGreaterThan(pos(map, "building"));
      expect(maxOf(allRoutes)).toBeLessThan(pos(map, "label-street"));
      expect(minOf(allScheduled)).toBeGreaterThan(pos(map, "label-place"));
      expect(maxOf(allScheduled)).toBeLessThan(pos(map, ANCHOR_IDS.scheduled));
      expect(minOf(allRealtime)).toBeGreaterThan(pos(map, ANCHOR_IDS.scheduled));
      expect(maxOf(allRealtime)).toBeLessThan(pos(map, ANCHOR_IDS.realtime));
      // Within an agency, layers keep their bottom-to-top order.
      const tl = groups(map, "translink");
      expect(tl.routes[0]).toBe("translink-routes-bus");
      expect(tl.routes.at(-1)).toBe("translink-routes-selected");
      expect(tl.realtime).toEqual(["translink-vehicles-icons", "translink-vehicles-dots", "translink-vehicles-labels"]);
    });
  }

  it("skips realtime or scheduled layers the agency doesn't have", () => {
    const map = mapWithBasemap();
    addAgencyLayers(map, { ...options("translink"), hasRealtime: false, hasSchedule: false });
    expect(groups(map, "translink").realtime).toEqual([]);
    expect(groups(map, "translink").scheduled).toEqual([]);
    expect(map.sources).toEqual(new Set(["translink-routes"]));
  });
});

describe("removeAgencyLayers", () => {
  it("removes one agency's layers and sources and leaves the other's", () => {
    const map = mapWithBasemap();
    const before = [...map.layers];
    addAgencyLayers(map, options("translink"));
    addAgencyLayers(map, options("ttc"));
    const ttcLayers = groups(map);
    removeAgencyLayers(map, "translink");
    expect(map.layers.filter((l) => l.startsWith("translink-"))).toEqual([]);
    expect([...map.sources].filter((s) => s.startsWith("translink-"))).toEqual([]);
    expect(map.layers.filter((l) => l.startsWith("ttc-"))).toEqual(ttcLayers);
    removeAgencyLayers(map, "ttc");
    expect(map.layers).toEqual(before);
    expect(map.sources.size).toBe(0);
  });

  it("can be re-added after removal", () => {
    const map = mapWithBasemap();
    addAgencyLayers(map, options("ttc"));
    removeAgencyLayers(map, "ttc");
    expect(() => addAgencyLayers(map, options("ttc"))).not.toThrow();
  });

  function groups(map: FakeMap) {
    return map.layers.filter((l) => l.startsWith("ttc-"));
  }
});

describe("DataNotice", () => {
  const html = renderToStaticMarkup(createElement(DataNotice));

  it("shows TransLink's notice word for word", () => {
    expect(html).toContain(TRANSLINK_NOTICE);
  });

  it("shows the TTC notice linked to the licence", () => {
    expect(html).toContain(TTC_NOTICE);
    expect(html).toContain(`href="${TTC_LICENCE_URL}"`);
  });
});
