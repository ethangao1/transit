// Adds and removes one agency's sources and layers. Works on a minimal map interface so the
// ordering and cleanup can be tested without MapLibre.
import type { AddLayerObject, SourceSpecification } from "maplibre-gl";
import { vehicleLayerBeforeId } from "./layerOrder";
import { routeLayers, routesSourceId, routesUrl } from "./routeLayers";
import { EMPTY_SCHEDULED, scheduledIds, scheduledLayers } from "./scheduledLayers";
import { EMPTY_VEHICLES, vehicleIds, vehicleLayers } from "./vehicleLayers";

type Listener = () => void;

/** The MapLibre methods used here. */
export interface LayerHost {
  addSource(id: string, source: SourceSpecification): unknown;
  removeSource(id: string): unknown;
  getSource(id: string): unknown;
  addLayer(layer: AddLayerObject, beforeId?: string): unknown;
  removeLayer(id: string): unknown;
  getLayer(id: string): unknown;
}

/** LayerHost plus the hover-cursor methods used by mountAgencyLayers. */
export interface MountHost extends LayerHost {
  on(type: "mouseenter" | "mouseleave", layerId: string, listener: Listener): unknown;
  off(type: "mouseenter" | "mouseleave", layerId: string, listener: Listener): unknown;
  getCanvas(): { style: { cursor: string } };
}

export interface AgencyLayerOptions {
  agencyId: string;
  publicUrl: string;
  /** Basemap layer to put routes below (its first label layer); undefined = top. */
  routesBeforeId: string | undefined;
  hasRealtime: boolean;
  hasSchedule: boolean;
}

/** Every source id an agency may add. */
export function agencySourceIds(agencyId: string): string[] {
  return [routesSourceId(agencyId), scheduledIds(agencyId).source, vehicleIds(agencyId).source];
}

/** Every layer id an agency may add, bottom to top within each group. */
export function agencyLayerIds(agencyId: string): string[] {
  return [
    ...routeLayers(agencyId).map((l) => l.id),
    ...scheduledLayers(agencyId).map((l) => l.id),
    ...vehicleLayers(agencyId).map((l) => l.id),
  ];
}

/**
 * Adds the agency's routes (below basemap labels), scheduled vehicles (before
 * `anchor-scheduled`) and realtime vehicles (before `anchor-realtime`). The anchors and the
 * shared scheduled icon must already be on the map.
 */
export function addAgencyLayers(map: LayerHost, o: AgencyLayerOptions): void {
  map.addSource(routesSourceId(o.agencyId), {
    type: "geojson",
    data: routesUrl({ publicUrl: o.publicUrl }),
    promoteId: "routeId",
  });
  for (const layer of routeLayers(o.agencyId)) map.addLayer(layer, o.routesBeforeId);

  if (o.hasSchedule) {
    map.addSource(scheduledIds(o.agencyId).source, { type: "geojson", data: EMPTY_SCHEDULED, promoteId: "id" });
    for (const layer of scheduledLayers(o.agencyId)) map.addLayer(layer, vehicleLayerBeforeId("scheduled"));
  }
  if (o.hasRealtime) {
    map.addSource(vehicleIds(o.agencyId).source, { type: "geojson", data: EMPTY_VEHICLES, promoteId: "id" });
    for (const layer of vehicleLayers(o.agencyId)) map.addLayer(layer, vehicleLayerBeforeId("realtime"));
  }
}

/** Removes whatever the agency added: layers first, then their sources. */
export function removeAgencyLayers(map: LayerHost, agencyId: string): void {
  for (const id of agencyLayerIds(agencyId)) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of agencySourceIds(agencyId)) if (map.getSource(id)) map.removeSource(id);
}

/** Layers that show a pointer cursor on hover: realtime dots and icons, scheduled icons. */
export function clickableLayerIds(o: Pick<AgencyLayerOptions, "agencyId" | "hasRealtime" | "hasSchedule">): string[] {
  return [
    ...(o.hasRealtime ? [vehicleIds(o.agencyId).dots, vehicleIds(o.agencyId).icons] : []),
    ...(o.hasSchedule ? [scheduledIds(o.agencyId).icons] : []),
  ];
}

/**
 * Adds an agency to the map (layers + hover cursor) and returns the cleanup that undoes it.
 * AgencyLayer runs this in an effect, so turning a city off removes everything it added.
 * The cleanup tolerates a map that was already removed.
 */
export function mountAgencyLayers(map: MountHost, o: AgencyLayerOptions): () => void {
  addAgencyLayers(map, o);
  const pointer = () => (map.getCanvas().style.cursor = "pointer");
  const unpointer = () => (map.getCanvas().style.cursor = "");
  const hover = clickableLayerIds(o);
  for (const layer of hover) {
    map.on("mouseenter", layer, pointer);
    map.on("mouseleave", layer, unpointer);
  }
  return () => {
    try {
      for (const layer of hover) {
        map.off("mouseenter", layer, pointer);
        map.off("mouseleave", layer, unpointer);
      }
      removeAgencyLayers(map, o.agencyId);
    } catch {
      // The map was removed first (TransitMap unmounting): nothing left to clean up.
    }
  };
}
