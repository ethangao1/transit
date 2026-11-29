"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Popup as MapLibrePopup } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { AGENCIES, type AgencyConfig } from "@/lib/agencies";
import type { Mode } from "@/lib/gtfs/types";
import AgencyLayer, { type AgencyStatus, type HitTest } from "./AgencyLayer";
import { ANCHOR_LAYERS } from "./layerOrder";
import CityPanel from "./CityPanel";
import { readStoredCities, storeCities } from "./cityPrefs";
import { fillMissingImage } from "./missingImages";
import { PitchToggleControl } from "./pitchToggleControl";
import type { PopupRow } from "./popupRows";
import { routeLayerBeforeId } from "./routeLayers";
import { SCHEDULED_ICON_ID, SCHEDULED_ICON_PIXEL_RATIO, scheduledVehicleIcon } from "./scheduledLayers";
import StatusBadge from "./StatusBadge";

const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/** Modes present in each agency's data (from the server), keyed by agency id. */
export type AgencyModes = Record<string, readonly Mode[]>;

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

interface MapState {
  map: MapLibreMap;
  /** Basemap layer that route layers go below (computed before any of our layers are added). */
  routesBeforeId: string | undefined;
}

/** Full-size MapLibre map with every agency's routes and vehicles. Fills its parent. */
export default function TransitMap({ agencyModes }: { agencyModes: AgencyModes }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [mapState, setMapState] = useState<MapState | null>(null);
  const popupRef = useRef<MapLibrePopup | null>(null);
  // Per-agency click handlers, registered by each AgencyLayer; checked in registry order.
  const hitTests = useRef(new Map<string, HitTest>());
  const registerHitTest = useCallback((agencyId: string, hitTest: HitTest | null) => {
    if (hitTest) hitTests.current.set(agencyId, hitTest);
    else hitTests.current.delete(agencyId);
  }, []);

  const [statuses, setStatuses] = useState<Record<string, AgencyStatus>>({});
  const onStatus = useCallback((agencyId: string, status: AgencyStatus | null) => {
    setStatuses((prev) => {
      const next = { ...prev };
      if (status) next[agencyId] = status;
      else delete next[agencyId];
      return next;
    });
  }, []);

  // Enabled cities; null until localStorage has been read after mount, so a city the user
  // turned off never starts fetching, and server and client render the same thing.
  const [enabled, setEnabled] = useState<ReadonlySet<string> | null>(null);
  const agencyIds = AGENCIES.map((a) => a.id);
  useEffect(() => {
    // Reading storage must wait until after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnabled(readStoredCities(AGENCIES.map((a) => a.id)));
  }, []);

  const [visibleModes, setVisibleModes] = useState<Record<string, ReadonlySet<Mode>>>(() =>
    Object.fromEntries(AGENCIES.map((a) => [a.id, new Set(agencyModes[a.id] ?? [])])),
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: MapLibreMap | undefined;
    let popup: MapLibrePopup | undefined;
    const first = AGENCIES[0];

    // Loaded here (not at module top) so MapLibre never runs during server rendering.
    import("maplibre-gl").then(({ Map, NavigationControl, Popup, setWorkerUrl }) => {
      if (cancelled) return;
      // MapLibre v6 finds its worker via import.meta.url, which the bundled build doesn't
      // expose as an http URL. Point it at the bundled worker file explicitly.
      setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      map = new Map({
        container,
        style: STYLE_URL,
        center: first.center,
        zoom: first.zoom,
        // Keep OpenFreeMap / OpenStreetMap credit expanded, including on small screens.
        attributionControl: { compact: false },
      });
      // The basemap asks for some POI icons its sprite doesn't have; give them a blank image
      // instead of a console warning per POI (missingImages.ts). Registered before the style loads.
      map.on("styleimagemissing", (e) => {
        if (map) fillMissingImage(map, e.id, new Set([SCHEDULED_ICON_ID]));
      });
      // visualizePitch tilts the compass icon so a tilted view is obvious.
      map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
      map.addControl(new PitchToggleControl(), "top-right");
      // closeOnClick is off because MapLibre's built-in close runs after our click handler, so
      // clicking another vehicle would open its popup and immediately close it. We close it
      // ourselves on clicks that miss every vehicle (see the map "click" handler below).
      popup = new Popup({ closeButton: true, closeOnClick: false, maxWidth: "260px" });
      popupRef.current = popup;

      map.on("load", () => {
        if (!map) return;
        // Above roads, bridges and buildings; below place/street labels so they stay readable.
        const routesBeforeId = routeLayerBeforeId(map.getStyle().layers);
        map.addImage(SCHEDULED_ICON_ID, scheduledVehicleIcon(), {
          sdf: true,
          pixelRatio: SCHEDULED_ICON_PIXEL_RATIO,
        });
        // Vehicles go on top of everything, including labels: each agency inserts its layers
        // before these anchors (scheduled below realtime). See layerOrder.ts.
        for (const layer of ANCHOR_LAYERS) map.addLayer(layer);

        // One handler for all clicks: a click on a vehicle switches the popup to it in one click,
        // even when another popup is open; a click on empty map closes it. A train's popup stays
        // where it was clicked.
        map.on("click", (e) => {
          if (!map || !popup) return;
          for (const hitTest of hitTests.current.values()) {
            const hit = hitTest(e);
            if (hit) {
              popup.setLngLat(hit.lngLat).setDOMContent(popupContent(hit.rows)).addTo(map);
              return;
            }
          }
          popup.remove();
        });

        setMapState({ map, routesBeforeId });
      });
    });

    return () => {
      cancelled = true;
      setMapState(null);
      popup?.remove();
      map?.remove();
    };
  }, []);

  const toggleCity = (agencyId: string) => {
    if (!enabled) return;
    const next = new Set(enabled);
    if (next.has(agencyId)) {
      next.delete(agencyId);
      // The open popup may belong to this city's vehicles, which are about to disappear.
      popupRef.current?.remove();
    } else next.add(agencyId);
    setEnabled(next);
    storeCities(next, agencyIds);
  };

  const goTo = (agency: AgencyConfig) => mapState?.map.flyTo({ center: agency.center, zoom: agency.zoom });

  const toggleMode = (agencyId: string, mode: Mode) =>
    setVisibleModes((prev) => {
      const next = new Set(prev[agencyId]);
      if (next.has(mode)) next.delete(mode);
      else next.add(mode);
      return { ...prev, [agencyId]: next };
    });

  // MapLibre's CSS forces `position: relative` on the map container, so the wrapper does the sizing.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" aria-label="Live Transit Map" />
      {mapState &&
        enabled &&
        AGENCIES.filter((agency) => enabled.has(agency.id)).map((agency) => (
          <AgencyLayer
            key={agency.id}
            map={mapState.map}
            agency={agency}
            modes={agencyModes[agency.id] ?? []}
            visibleModes={visibleModes[agency.id]}
            routesBeforeId={mapState.routesBeforeId}
            onStatus={onStatus}
            registerHitTest={registerHitTest}
          />
        ))}
      <StatusBadge
        entries={AGENCIES.filter((a) => statuses[a.id]).map((a) => ({ name: a.city, ...statuses[a.id] }))}
      />
      <CityPanel
        agencies={AGENCIES}
        agencyModes={agencyModes}
        enabled={enabled}
        visibleModes={visibleModes}
        onToggleCity={toggleCity}
        onToggleMode={toggleMode}
        onGo={goTo}
      />
    </div>
  );
}
