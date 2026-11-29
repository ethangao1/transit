import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAgency } from "../../lib/agencies";
import { agencyDataDir, getLookups } from "../../lib/gtfs/lookups";
import { decodeFeed } from "../../lib/realtime/fetchFeeds";
import { buildVehicles } from "../../lib/realtime/merge";
import { summarizeFeeds } from "../../lib/realtime/summarize";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime/stm");
const positions = decodeFeed(readFileSync(path.join(fixtures, "positions.pb")));
const tripUpdates = decodeFeed(readFileSync(path.join(fixtures, "tripupdates.pb")));

describe("STM config", () => {
  const stm = getAgency("stm");

  it("uses the v2 feeds with the key in the apikey header", () => {
    expect(stm.realtime).toMatchObject({
      positions: "https://api.stm.info/pub/od/gtfs-rt/ic/v2/vehiclePositions",
      tripUpdates: "https://api.stm.info/pub/od/gtfs-rt/ic/v2/tripUpdates",
      auth: { type: "header", header: "apikey", envVar: "STM_API_KEY" },
    });
  });

  it("shows the metro from the schedule (buses only in the feed)", () => {
    expect(stm.scheduledModes).toEqual(["metro"]);
  });
});

describe("STM fixtures", () => {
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

describe("STM static data", () => {
  it("has bus and metro routes", async () => {
    const { routes, meta } = await getLookups(agencyDataDir("stm"));
    expect(meta.modes).toEqual(["bus", "metro"]);
    expect(routes["1"]).toMatchObject({ mode: "metro", shortName: "1" });
    expect(routes["24"]).toMatchObject({ mode: "bus" });
  });

  it("matches almost every realtime trip_id, all buses", async () => {
    const lookups = await getLookups(agencyDataDir("stm"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups);
    const withTrip = positions.entity.filter((e) => e.vehicle?.trip?.tripId);
    const known = withTrip.filter((e) => lookups.trips[e.vehicle!.trip!.tripId!]);
    expect(known.length / withTrip.length).toBeGreaterThan(0.95);
    expect(new Set(vehicles.map((v) => v.mode))).toEqual(new Set(["bus"]));
  });

  it("gives headsigns that name the route, not just a direction", async () => {
    const lookups = await getLookups(agencyDataDir("stm"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups);
    for (const v of vehicles) {
      expect(v.headsign).toMatch(/^\S+ .+ – /);
      expect(v.headsign!.startsWith(v.routeShortName!)).toBe(true);
    }
  });

  it("gives delays from predicted times for most vehicles with a known trip", async () => {
    const lookups = await getLookups(agencyDataDir("stm"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups).filter((v) => v.tripId && lookups.trips[v.tripId]);
    const withDelay = vehicles.filter((v) => v.delaySec !== null);
    expect(withDelay.length / vehicles.length).toBeGreaterThan(0.8);
    const plausible = withDelay.filter((v) => Math.abs(v.delaySec!) < 3600);
    expect(plausible.length / withDelay.length).toBeGreaterThan(0.98);
  });
});
