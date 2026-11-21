"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibreMap, Popup as MapLibrePopup } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { getAgency } from "@/lib/agencies";
import type { Vehicle } from "@/lib/realtime/types";
import type { Mode } from "@/lib/gtfs/types";
import type { ScheduledVehicle } from "@/lib/schedule/positions";
import ModePanel from "./ModePanel";
import { PitchToggleControl } from "./pitchToggleControl";
import { scheduledPopupRows, vehiclePopupRows, type PopupRow } from "./popupRows";
import {
  ROUTE_LAYERS,
  ROUTE_TIER_FILTERS,
  ROUTES_SOURCE_ID,
  routeLayerBeforeId,
  routesUrl,
  tierFilterForModes,
} from "./routeLayers";
import {
  EMPTY_SCHEDULED,
  SCHEDULED_ICON_ID,
  SCHEDULED_ICON_PIXEL_RATIO,
  SCHEDULED_LAYER_IDS,
  SCHEDULED_LAYERS,
  SCHEDULED_SOURCE_ID,
  scheduledToGeoJson,
  scheduledVehicleIcon,
} from "./scheduledLayers";
import StatusBadge from "./StatusBadge";
import { useScheduledVehicles } from "./useScheduledVehicles";
import { useVehicles } from "./useVehicles";
import {
  EMPTY_VEHICLES,
  VEHICLE_LAYER_IDS,
  VEHICLE_LAYERS,
  VEHICLES_SOURCE_ID,
  vehicleFilterForModes,
  vehiclesToGeoJson,
} from "./vehicleLayers";

const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/** Popup body built from text nodes, so feed values can't inject HTML. */
function popupContent(rows: PopupRow[]): HTMLElement {
  const root = document.createElement("div");
  root.className = "text-xs text-zinc-900";
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = `${label}: `;
    row.append(strong, value);
    root.append(row);
  }
  return root;
}

/** Full-size MapLibre map with one agency's routes and live vehicles. Fills its parent. */
export default function TransitMap({ agencyId, modes }: { agencyId: string; modes: readonly Mode[] }) {
  const agency = getAgency(agencyId);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const { vehicles, lastUpdated, error } = useVehicles(agency.id);
  // Latest vehicles for the click handler, without re-binding it every poll.
  const vehiclesRef = useRef<Vehicle[]>(vehicles);
  // Scheduled vehicles (modes with no realtime data) update every ~150 ms straight into the map source,
  // without React state; the ref keeps the latest list for the click handler.
  const scheduledRef = useRef<ScheduledVehicle[]>([]);
  const onScheduledUpdate = useCallback((list: ScheduledVehicle[]) => {
    scheduledRef.current = list;
    mapRef.current?.getSource<GeoJSONSource>(SCHEDULED_SOURCE_ID)?.setData(scheduledToGeoJson(list));
  }, []);
  const schedule = useScheduledVehicles(agency, onScheduledUpdate);
  const timezoneRef = useRef<string | null>(null);
  useEffect(() => {
    timezoneRef.current = schedule.timezone;
  }, [schedule.timezone]);
  const [visibleModes, setVisibleModes] = useState<ReadonlySet<Mode>>(() => new Set(modes));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: MapLibreMap | undefined;
    let popup: MapLibrePopup | undefined;

    // Loaded here (not at module top) so MapLibre never runs during server rendering.
    import("maplibre-gl").then(({ Map, NavigationControl, Popup, setWorkerUrl }) => {
      if (cancelled) return;
      // MapLibre v6 finds its worker via import.meta.url, which the bundled build doesn't
      // expose as an http URL. Point it at the bundled worker file explicitly.
      setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      map = new Map({
        container,
        style: STYLE_URL,
        center: agency.center,
        zoom: agency.zoom,
        // Keep OpenFreeMap / OpenStreetMap credit expanded, including on small screens.
        attributionControl: { compact: false },
      });
      // visualizePitch tilts the compass icon so a tilted view is obvious.
      map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
      map.addControl(new PitchToggleControl(), "top-right");
      // closeOnClick is off because MapLibre's built-in close runs after our click handler, so
      // clicking another bus would open its popup and immediately close it. We close it ourselves
      // on clicks that miss every vehicle (see the map "click" handler below).
      popup = new Popup({ closeButton: true, closeOnClick: false, maxWidth: "260px" });

      map.on("load", () => {
        if (!map) return;
        map.addSource(ROUTES_SOURCE_ID, { type: "geojson", data: routesUrl(agency), promoteId: "routeId" });
        // Above roads, bridges and buildings; below place/street labels so they stay readable.
        const beforeId = routeLayerBeforeId(map.getStyle().layers);
        for (const layer of ROUTE_LAYERS) map.addLayer(layer, beforeId);

        // Vehicles go on top of everything, including labels: scheduled ones first, buses above them.
        map.addImage(SCHEDULED_ICON_ID, scheduledVehicleIcon(), {
          sdf: true,
          pixelRatio: SCHEDULED_ICON_PIXEL_RATIO,
        });
        map.addSource(SCHEDULED_SOURCE_ID, { type: "geojson", data: EMPTY_SCHEDULED, promoteId: "id" });
        for (const layer of SCHEDULED_LAYERS) map.addLayer(layer);
        map.addSource(VEHICLES_SOURCE_ID, { type: "geojson", data: EMPTY_VEHICLES, promoteId: "id" });
        for (const layer of VEHICLE_LAYERS) map.addLayer(layer);

        // One handler for all clicks: a click on a vehicle switches the popup to it in one click,
        // even when another popup is open; a click on empty map closes it. Buses are checked first
        // because they draw on top. A train's popup stays where it was clicked.
        map.on("click", (e) => {
          if (!map || !popup) return;
          const idAt = (layer: string) => map!.queryRenderedFeatures(e.point, { layers: [layer] })[0]?.properties?.id;
          const busId = idAt(VEHICLE_LAYER_IDS.dots);
          const bus = busId === undefined ? undefined : vehiclesRef.current.find((v) => v.id === busId);
          if (bus) {
            popup.setLngLat([bus.lon, bus.lat]).setDOMContent(popupContent(vehiclePopupRows(bus))).addTo(map);
            return;
          }
          const trainId = idAt(SCHEDULED_LAYER_IDS.icons);
          const train = trainId === undefined ? undefined : scheduledRef.current.find((v) => v.id === trainId);
          const tz = timezoneRef.current;
          if (train && tz) {
            popup.setLngLat([train.lon, train.lat]).setDOMContent(popupContent(scheduledPopupRows(train, tz))).addTo(map);
            return;
          }
          popup.remove();
        });
        for (const layerId of [VEHICLE_LAYER_IDS.dots, SCHEDULED_LAYER_IDS.icons]) {
          map.on("mouseenter", layerId, () => map && (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layerId, () => map && (map.getCanvas().style.cursor = ""));
        }

        mapRef.current = map;
        setMapReady(true);
      });
    });

    return () => {
      cancelled = true;
      mapRef.current = null;
      popup?.remove();
      map?.remove();
    };
    // The agency is fixed for the life of the map (it comes from a server-rendered prop).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push each poll's vehicles into the existing source instead of recreating layers.
  useEffect(() => {
    vehiclesRef.current = vehicles;
    if (!mapReady) return;
    mapRef.current?.getSource<GeoJSONSource>(VEHICLES_SOURCE_ID)?.setData(vehiclesToGeoJson(vehicles));
  }, [vehicles, mapReady]);

  // Show or hide modes by filtering the existing layers; no data is re-fetched.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const shown = modes.every((m) => visibleModes.has(m)) ? null : [...visibleModes];
    for (const [layerId, base] of ROUTE_TIER_FILTERS) map.setFilter(layerId, tierFilterForModes(base, shown));
    const vehicleFilter = vehicleFilterForModes(shown);
    for (const layer of [...VEHICLE_LAYERS, ...SCHEDULED_LAYERS]) map.setFilter(layer.id, vehicleFilter);
  }, [visibleModes, modes, mapReady]);

  const toggleMode = (mode: Mode) =>
    setVisibleModes((prev) => {
      const next = new Set(prev);
      if (next.has(mode)) next.delete(mode);
      else next.add(mode);
      return next;
    });

  // MapLibre's CSS forces `position: relative` on the map container, so the wrapper does the sizing.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" aria-label="Map of TransLink routes and vehicles" />
      <StatusBadge
        vehicleCount={vehicles.length}
        lastUpdated={lastUpdated}
        error={error}
        scheduleError={schedule.error}
      />
      <ModePanel agency={agency} modes={modes} visible={visibleModes} onToggle={toggleMode} />
    </div>
  );
}
