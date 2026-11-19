"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { ROUTE_LAYERS, ROUTES_SOURCE_ID, ROUTES_URL, routeLayerBeforeId } from "./routeLayers";

const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const VANCOUVER: [number, number] = [-123.1, 49.25];

/** Full-size MapLibre map showing every TransLink route. Fills its parent. */
export default function TransitMap() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: import("maplibre-gl").Map | undefined;

    // Loaded here (not at module top) so MapLibre never runs during server rendering.
    import("maplibre-gl").then(({ Map, NavigationControl, setWorkerUrl }) => {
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

      map.on("load", () => {
        if (!map) return;
        map.addSource(ROUTES_SOURCE_ID, {
          type: "geojson",
          data: ROUTES_URL,
          promoteId: "routeId",
        });
        // Above roads, bridges and buildings; below place/street labels so they stay readable.
        const beforeId = routeLayerBeforeId(map.getStyle().layers);
        for (const layer of ROUTE_LAYERS) map.addLayer(layer, beforeId);
      });
    });

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, []);

  // MapLibre's CSS forces `position: relative` on the map container, so the wrapper does the sizing.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" aria-label="Map of TransLink routes" />
    </div>
  );
}
