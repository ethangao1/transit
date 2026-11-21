"use client";

import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";
import type { AgencyConfig } from "@/lib/agencies";
import type { Mode } from "@/lib/gtfs/types";
import type { Vehicle } from "@/lib/realtime/types";
import type { ScheduledVehicle } from "@/lib/schedule/positions";
import { addAgencyLayers, removeAgencyLayers } from "./agencyMapLayers";
import { scheduledPopupRows, vehiclePopupRows, type PopupRow } from "./popupRows";
import { routeTierFilters, tierFilterForModes } from "./routeLayers";
import { scheduledIds, scheduledLayers, scheduledToGeoJson } from "./scheduledLayers";
import { useScheduledVehicles } from "./useScheduledVehicles";
import { useVehicles } from "./useVehicles";
import { mapFeatureId, vehicleFilterForModes, vehicleIds, vehicleLayers, vehiclesToGeoJson } from "./vehicleLayers";

/** What a click on the map hit: where to open the popup and what to show. */
export interface PopupHit {
  lngLat: [number, number];
  rows: PopupRow[];
}

export type HitTest = (e: MapMouseEvent) => PopupHit | null;

export interface AgencyStatus {
  vehicleCount: number;
  lastUpdated: number | null;
  error: string | null;
  scheduleError: string | null;
}

interface Props {
  map: MapLibreMap;
  agency: AgencyConfig;
  /** Modes present in this agency's data. */
  modes: readonly Mode[];
  visibleModes: ReadonlySet<Mode>;
  routesBeforeId: string | undefined;
  onStatus: (agencyId: string, status: AgencyStatus | null) => void;
  registerHitTest: (agencyId: string, hitTest: HitTest | null) => void;
}

/**
 * Non-visual: owns one agency's data hooks and its sources and layers on the map. Unmounting
 * it stops polling and the schedule tick, and removes everything it added.
 */
export default function AgencyLayer({
  map,
  agency,
  modes,
  visibleModes,
  routesBeforeId,
  onStatus,
  registerHitTest,
}: Props) {
  const id = agency.id;
  const hasRealtime = agency.realtime !== null;
  const hasSchedule = agency.scheduledModes.some((m) => modes.includes(m));

  const { vehicles, lastUpdated, error } = useVehicles(id, hasRealtime);
  const vehiclesRef = useRef<Vehicle[]>(vehicles);
  const scheduledRef = useRef<ScheduledVehicle[]>([]);
  const onScheduledUpdate = useCallback(
    (list: ScheduledVehicle[]) => {
      scheduledRef.current = list;
      map.getSource<GeoJSONSource>(scheduledIds(id).source)?.setData(scheduledToGeoJson(id, list));
    },
    [map, id],
  );
  const schedule = useScheduledVehicles(agency, onScheduledUpdate, hasSchedule);
  const timezoneRef = useRef<string | null>(null);
  useEffect(() => {
    timezoneRef.current = schedule.timezone;
  }, [schedule.timezone]);

  // Sources and layers live as long as this component.
  useEffect(() => {
    addAgencyLayers(map, { agencyId: id, publicUrl: agency.publicUrl, routesBeforeId, hasRealtime, hasSchedule });

    const realtimeLayer = vehicleIds(id).dots;
    const scheduledLayer = scheduledLayers(id)[0].id;
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const unpointer = () => (map.getCanvas().style.cursor = "");
    const hoverLayers = [...(hasRealtime ? [realtimeLayer] : []), ...(hasSchedule ? [scheduledLayer] : [])];
    for (const layer of hoverLayers) {
      map.on("mouseenter", layer, pointer);
      map.on("mouseleave", layer, unpointer);
    }

    // Realtime vehicles first (they draw on top), then scheduled ones.
    registerHitTest(id, (e) => {
      const idAt = (layer: string) =>
        map.getLayer(layer) ? map.queryRenderedFeatures(e.point, { layers: [layer] })[0]?.properties?.id : undefined;
      const busId = hasRealtime ? idAt(realtimeLayer) : undefined;
      const bus = busId === undefined ? undefined : vehiclesRef.current.find((v) => mapFeatureId(id, v.id) === busId);
      if (bus) return { lngLat: [bus.lon, bus.lat], rows: vehiclePopupRows(bus) };
      const trainId = hasSchedule ? idAt(scheduledLayer) : undefined;
      const train =
        trainId === undefined ? undefined : scheduledRef.current.find((v) => mapFeatureId(id, v.id) === trainId);
      const tz = timezoneRef.current;
      if (train && tz) return { lngLat: [train.lon, train.lat], rows: scheduledPopupRows(train, tz) };
      return null;
    });

    return () => {
      registerHitTest(id, null);
      for (const layer of hoverLayers) {
        map.off("mouseenter", layer, pointer);
        map.off("mouseleave", layer, unpointer);
      }
      // The map may already be gone (TransitMap unmounting); then there's nothing to remove.
      try {
        removeAgencyLayers(map, id);
      } catch {
        /* map removed */
      }
    };
    // The agency config is static; the props listed here never change for a mounted layer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id]);

  // Push each poll's vehicles into the existing source.
  useEffect(() => {
    vehiclesRef.current = vehicles;
    if (hasRealtime) map.getSource<GeoJSONSource>(vehicleIds(id).source)?.setData(vehiclesToGeoJson(id, vehicles));
  }, [map, id, vehicles, hasRealtime]);

  // Show or hide modes by filtering the existing layers; no data is re-fetched.
  useEffect(() => {
    const shown = modes.every((m) => visibleModes.has(m)) ? null : [...visibleModes];
    for (const [layerId, base] of routeTierFilters(id)) map.setFilter(layerId, tierFilterForModes(base, shown));
    const vehicleFilter = vehicleFilterForModes(shown);
    const layers = [...(hasRealtime ? vehicleLayers(id) : []), ...(hasSchedule ? scheduledLayers(id) : [])];
    for (const layer of layers) map.setFilter(layer.id, vehicleFilter);
  }, [map, id, modes, visibleModes, hasRealtime, hasSchedule]);

  useEffect(() => {
    onStatus(id, { vehicleCount: vehicles.length, lastUpdated, error, scheduleError: schedule.error });
  }, [onStatus, id, vehicles.length, lastUpdated, error, schedule.error]);
  useEffect(() => () => onStatus(id, null), [onStatus, id]);

  return null;
}
