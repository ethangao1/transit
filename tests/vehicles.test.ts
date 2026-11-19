import { describe, expect, it } from "vitest";
import { vehiclesToGeoJson } from "../app/components/vehicleLayers";
import { formatAge, formatDelay, isStale, STALE_AFTER_MS } from "../lib/realtime/format";
import type { Vehicle } from "../lib/realtime/types";

describe("formatDelay", () => {
  it("treats ±60 s as on time", () => {
    expect(formatDelay(0)).toBe("On time");
    expect(formatDelay(60)).toBe("On time");
    expect(formatDelay(-60)).toBe("On time");
  });

  it("rounds to whole minutes, late or early", () => {
    expect(formatDelay(61)).toBe("1 min late");
    expect(formatDelay(150)).toBe("3 min late");
    expect(formatDelay(-181)).toBe("3 min early");
    expect(formatDelay(1532)).toBe("26 min late");
  });

  it("shows No data for null", () => {
    expect(formatDelay(null)).toBe("No data");
    expect(formatDelay(NaN)).toBe("No data");
  });
});

describe("formatAge", () => {
  const now = 1_795_058_200_000;
  it("formats seconds, minutes and hours", () => {
    expect(formatAge(1_795_058_175, now)).toBe("25 s ago");
    expect(formatAge(1_795_058_200 - 597, now)).toBe("9 min ago");
    expect(formatAge(1_795_058_200 - 7300, now)).toBe("2 h ago");
  });

  it("clamps future timestamps and handles null", () => {
    expect(formatAge(1_795_058_300, now)).toBe("0 s ago");
    expect(formatAge(null, now)).toBe("unknown");
  });
});

describe("isStale", () => {
  it("is stale with no data or old data", () => {
    expect(isStale(null, 1000)).toBe(true);
    expect(isStale(0, STALE_AFTER_MS + 1)).toBe(true);
    expect(isStale(0, STALE_AFTER_MS)).toBe(false);
  });
});

describe("vehiclesToGeoJson", () => {
  const base: Vehicle = {
    id: "8121", label: "8121", lat: 49.26, lon: -123.1, bearing: null, tripId: "T", routeId: "6641",
    routeShortName: "99", mode: "bus", color: "#d04110", headsign: "99 UBC", shapeId: "S", directionId: 0,
    delaySec: -48, canceled: false, stopId: "1", currentStopSequence: 3, timestamp: 1,
  };

  it("makes a [lon, lat] point per vehicle with id and display properties", () => {
    const fc = vehiclesToGeoJson([base]);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]).toEqual({
      type: "Feature",
      id: "8121",
      geometry: { type: "Point", coordinates: [-123.1, 49.26] },
      properties: { id: "8121", routeShortName: "99", mode: "bus", color: "#d04110" },
    });
  });

  it("falls back for vehicles with an unknown route", () => {
    const fc = vehiclesToGeoJson([{ ...base, routeShortName: null, mode: null, color: null }]);
    expect(fc.features[0].properties).toMatchObject({ routeShortName: "6641", mode: "unknown", color: "#666666" });
    const noRoute = vehiclesToGeoJson([{ ...base, routeShortName: null, routeId: null }]);
    expect(noRoute.features[0].properties.routeShortName).toBe("?");
  });
});
