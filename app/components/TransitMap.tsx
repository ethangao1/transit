"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibreMap, Popup as MapLibrePopup } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { formatAge, formatDelay } from "@/lib/realtime/format";
import type { Vehicle } from "@/lib/realtime/types";
import type { Mode } from "@/lib/gtfs/types";
import ModePanel from "./ModePanel";
import {
  ROUTE_LAYERS,
  ROUTE_TIER_FILTERS,
  ROUTES_SOURCE_ID,
  ROUTES_URL,
  routeLayerBeforeId,
  tierFilterForModes,
} from "./routeLayers";
import StatusBadge from "./StatusBadge";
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
const VANCOUVER: [number, number] = [-123.1, 49.25];

/** Popup body built from text nodes, so feed values can't inject HTML. */
function vehiclePopupContent(v: Vehicle): HTMLElement {
  const root = document.createElement("div");
  root.className = "text-xs text-zinc-900";
  const rows: [string, string][] = [
    ["Route", v.routeShortName ?? v.routeId ?? "Unknown"],
    ["To", v.headsign ?? "Unknown"],
    ["Vehicle", v.label],
    ["Delay", v.canceled ? "Trip cancelled" : formatDelay(v.delaySec)],
    ["Position", formatAge(v.timestamp)],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = `${label}: `;
    row.append(strong, value);
    root.append(row);
  }
  return root;
}

/** Full-size MapLibre map with every TransLink route and live vehicles. Fills its parent. */
export default function TransitMap({ modes }: { modes: readonly Mode[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const { vehicles, lastUpdated, error } = useVehicles();
  // Latest vehicles for the click handler, without re-binding it every poll.
  const vehiclesRef = useRef<Vehicle[]>(vehicles);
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
        center: VANCOUVER,
        zoom: 10,
        // Keep OpenFreeMap / OpenStreetMap credit expanded, including on small screens.
        attributionControl: { compact: false },
      });
      map.addControl(new NavigationControl(), "top-right");
      // closeOnClick is off because MapLibre's built-in close runs after our click handler, so
      // clicking another bus would open its popup and immediately close it. We close it ourselves
      // on clicks that miss every vehicle (see the map "click" handler below).
      popup = new Popup({ closeButton: true, closeOnClick: false, maxWidth: "260px" });

      map.on("load", () => {
        if (!map) return;
        map.addSource(ROUTES_SOURCE_ID, { type: "geojson", data: ROUTES_URL, promoteId: "routeId" });
        // Above roads, bridges and buildings; below place/street labels so they stay readable.
        const beforeId = routeLayerBeforeId(map.getStyle().layers);
        for (const layer of ROUTE_LAYERS) map.addLayer(layer, beforeId);

        // Vehicles go on top of everything, including labels.
        map.addSource(VEHICLES_SOURCE_ID, { type: "geojson", data: EMPTY_VEHICLES, promoteId: "id" });
        for (const layer of VEHICLE_LAYERS) map.addLayer(layer);

        // One handler for all clicks: a click on a bus switches the popup to that bus in one
        // click, even when another bus's popup is open; a click on empty map closes it.
        map.on("click", (e) => {
          if (!map || !popup) return;
          const hit = map.queryRenderedFeatures(e.point, { layers: [VEHICLE_LAYER_IDS.dots] })[0];
          const id = hit?.properties?.id;
          const vehicle = id === undefined ? undefined : vehiclesRef.current.find((v) => v.id === id);
          if (!vehicle) {
            popup.remove();
            return;
          }
          popup.setLngLat([vehicle.lon, vehicle.lat]).setDOMContent(vehiclePopupContent(vehicle)).addTo(map);
        });
        map.on("mouseenter", VEHICLE_LAYER_IDS.dots, () => map && (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", VEHICLE_LAYER_IDS.dots, () => map && (map.getCanvas().style.cursor = ""));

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
    for (const layer of VEHICLE_LAYERS) map.setFilter(layer.id, vehicleFilter);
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
      <StatusBadge vehicleCount={vehicles.length} lastUpdated={lastUpdated} error={error} />
      <ModePanel modes={modes} visible={visibleModes} onToggle={toggleMode} />
    </div>
  );
}
