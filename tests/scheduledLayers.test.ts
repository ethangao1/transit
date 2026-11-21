import { describe, expect, it } from "vitest";
import { nextStopRow, scheduledPopupRows } from "../app/components/popupRows";
import {
  scheduledIds,
  scheduledLayers,
  scheduledToGeoJson,
  scheduledVehicleIcon,
} from "../app/components/scheduledLayers";
import { vehicleFilterForModes } from "../app/components/vehicleLayers";
import { formatClockTime } from "../lib/schedule/format";
import type { ScheduledVehicle } from "../lib/schedule/positions";

const TZ = "America/Vancouver";
// 2026-11-19 10:42 in Vancouver (UTC−7 year-round since 2026).
const AT_10_42 = Date.UTC(2026, 10, 19, 17, 42);

const train: ScheduledVehicle = {
  id: "15521851",
  tripId: "15521851",
  routeId: "30053",
  label: "Expo Line",
  mode: "metro",
  color: "#0033a0",
  headsign: "Expo Line To King George",
  lon: -122.95,
  lat: 49.21,
  bearing: 123.4,
  nextStop: { stopId: "8000", name: "Waterfront Station", timeMs: AT_10_42 },
};

describe("scheduledToGeoJson", () => {
  it("makes a point per vehicle with route colour and bearing", () => {
    expect(scheduledToGeoJson("translink", [train]).features).toEqual([
      {
        type: "Feature",
        id: "translink:15521851",
        geometry: { type: "Point", coordinates: [-122.95, 49.21] },
        properties: { id: "translink:15521851", label: "Expo Line", mode: "metro", color: "#0033a0", bearing: 123.4 },
      },
    ]);
  });
});

describe("scheduled layers", () => {
  it("colour the icon from the route and rotate it by bearing on the map plane", () => {
    const [icons] = scheduledLayers("translink");
    expect(icons.source).toBe(scheduledIds("translink").source);
    expect(icons.paint?.["icon-color"]).toEqual(["get", "color"]);
    expect(icons.layout?.["icon-rotate"]).toEqual(["get", "bearing"]);
    expect(icons.layout?.["icon-rotation-alignment"]).toBe("map");
  });

  it("accept the shared mode filter (scheduled features carry `mode`)", () => {
    expect(vehicleFilterForModes(["bus"])).toEqual([
      "any",
      ["==", ["get", "mode"], "unknown"],
      ["in", ["get", "mode"], ["literal", ["bus"]]],
    ]);
  });
});

describe("scheduledVehicleIcon", () => {
  const icon = scheduledVehicleIcon();
  const alpha = (x: number, y: number) => icon.data[(y * icon.width + x) * 4 + 3];

  it("is a tall image (points north before rotation) with RGBA data", () => {
    expect(icon.height).toBeGreaterThan(icon.width);
    expect(icon.data.length).toBe(icon.width * icon.height * 4);
  });

  it("encodes distance: opaque inside, 192 near the edge, fading outside", () => {
    const cx = Math.floor(icon.width / 2);
    const cy = Math.floor(icon.height / 2);
    expect(alpha(cx, cy)).toBe(255);
    expect(alpha(0, 0)).toBe(0);
    // The left edge of the rectangle is 12 px (padding) in from the image edge.
    expect(alpha(12, cy)).toBeGreaterThanOrEqual(176);
    expect(alpha(12, cy)).toBeLessThanOrEqual(208);
  });
});

describe("popup rows", () => {
  it("formats times in the agency timezone", () => {
    expect(formatClockTime(AT_10_42, TZ)).toBe("10:42 AM");
  });

  it("shows route, schedule note and next stop for a train", () => {
    expect(scheduledPopupRows(train, TZ)).toEqual([
      ["Route", "Expo Line To King George"],
      ["Data", "Scheduled (no live data)"],
      ["Next stop", "Waterfront Station"],
    ]);
  });

  it("shows End of line when there's no next stop, and the line name without a headsign", () => {
    const rows = scheduledPopupRows({ ...train, headsign: "", nextStop: null }, TZ);
    expect(rows[0]).toEqual(["Route", "Expo Line"]);
    expect(nextStopRow(null, TZ)).toEqual(["Next stop", "End of line"]);
  });
});
