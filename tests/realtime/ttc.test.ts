import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAgency } from "../../lib/agencies";
import { agencyDataDir, getLookups } from "../../lib/gtfs/lookups";
import { decodeFeed } from "../../lib/realtime/fetchFeeds";
import { buildVehicles } from "../../lib/realtime/merge";
import { summarizeFeeds } from "../../lib/realtime/summarize";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime/ttc");
const positions = decodeFeed(readFileSync(path.join(fixtures, "positions.pb")));
const tripUpdates = decodeFeed(readFileSync(path.join(fixtures, "tripupdates.pb")));

describe("TTC config", () => {
  const ttc = getAgency("ttc");

  it("uses the documented gtfsrt.ttc.ca feeds without a key", () => {
    expect(ttc.realtime).toMatchObject({
      positions: "https://gtfsrt.ttc.ca/vehicles/position?format=binary",
      tripUpdates: "https://gtfsrt.ttc.ca/trips/update?format=binary",
      alerts: "https://gtfsrt.ttc.ca/alerts/all?format=binary",
      auth: { type: "none" },
    });
  });

  it("shows the subway from the schedule (no subway vehicles in the feed)", () => {
    expect(ttc.scheduledModes).toEqual(["metro"]);
  });
});

describe("TTC fixtures", () => {
  const summary = summarizeFeeds(positions, tripUpdates);

  it("decode, with positions and bearings for every vehicle", () => {
    expect(summary.positions.vehicles).toBeGreaterThan(0);
    expect(summary.positions.withPosition).toBe(summary.positions.vehicles);
    expect(summary.positions.withBearing).toBe(summary.positions.vehicles);
    expect(summary.tripUpdates.stopTimeUpdates).toBeGreaterThan(0);
  });

  it("send predicted times, not delays", () => {
    expect(summary.tripUpdates.arrivalTime).toBeGreaterThan(0);
    expect(summary.tripUpdates.arrivalDelay).toBe(0);
  });
});

describe("TTC static data", () => {
  it("has bus, metro and tram routes", async () => {
    const { routes, meta } = await getLookups(agencyDataDir("ttc"));
    const modes = new Set(Object.values(routes).map((r) => r.mode));
    expect([...modes].sort()).toEqual(["bus", "metro", "tram"]);
    expect(meta.modes).toEqual(["bus", "metro", "tram"]);
    expect(routes["1"]).toMatchObject({ mode: "metro", shortName: "1" });
    expect(routes["504"]).toMatchObject({ mode: "tram" });
  });

  it("matches almost every realtime trip_id (merged GTFS)", async () => {
    const lookups = await getLookups(agencyDataDir("ttc"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups);
    const withTrip = positions.entity.filter((e) => e.vehicle?.trip?.tripId);
    const known = withTrip.filter((e) => lookups.trips[e.vehicle!.trip!.tripId!]);
    expect(known.length / withTrip.length).toBeGreaterThan(0.95);
    const modes = new Set(vehicles.map((v) => v.mode));
    expect(modes.has("bus")).toBe(true);
    expect(modes.has("tram")).toBe(true);
    expect(modes.has("metro")).toBe(false);
  });

  it("gives delays from predicted times for most vehicles with a known trip", async () => {
    const lookups = await getLookups(agencyDataDir("ttc"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups).filter((v) => v.tripId && lookups.trips[v.tripId]);
    const withDelay = vehicles.filter((v) => v.delaySec !== null);
    expect(withDelay.length / vehicles.length).toBeGreaterThan(0.8);
    // Plausible: within an hour either way for almost all of them.
    const plausible = withDelay.filter((v) => Math.abs(v.delaySec!) < 3600);
    expect(plausible.length / withDelay.length).toBeGreaterThan(0.98);
  });
});
