import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AgencyConfig } from "../../lib/agencies";
import { translink } from "../../lib/agencies/translink";
import type { GtfsLookups } from "../../lib/gtfs/lookups";
import { loadVehicles, vehiclesResultToResponse } from "../../lib/realtime/loadVehicles";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime/translink");
const positionBytes = readFileSync(path.join(fixtures, "positions.pb"));
const tripUpdateBytes = readFileSync(path.join(fixtures, "tripupdates.pb"));
const SECRET = "test-secret-key-123";
const env = { TRANSLINK_API_KEY: SECRET };

const lookups = async (): Promise<GtfsLookups> => ({
  routes: {},
  trips: {},
  meta: { feedVersion: "T", feedStartDate: "", feedEndDate: "", builtAt: "", modes: [], timezone: "America/Vancouver" },
  stopTimes: {},
});

const feedFetch = vi.fn<typeof fetch>(async (url) =>
  new Response(new Blob([String(url).startsWith(translink.realtime!.positions) ? positionBytes : tripUpdateBytes])),
);

describe("loadVehicles", () => {
  it("returns vehicles with timestamps on success", async () => {
    const result = await loadVehicles(translink, { env, fetchImpl: feedFetch, lookups, now: () => 1234 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.generatedAt).toBe(1234);
    expect(result.data.feedTimestamp).toBeGreaterThan(1_700_000_000);
    expect(result.data.vehicles.length).toBeGreaterThan(0);
    // Unknown routes in these empty lookups still produce vehicles.
    expect(result.data.vehicles[0].routeShortName).toBeNull();
  });

  it("reports a missing API key, naming the env var", async () => {
    const result = await loadVehicles(translink, { env: {}, fetchImpl: feedFetch, lookups });
    expect(result).toEqual({ ok: false, kind: "missing_api_key", message: "Server is missing TRANSLINK_API_KEY" });
  });

  it("reports upstream failures naming the agency, without the key or URL", async () => {
    const failing = vi.fn<typeof fetch>(async () => new Response("down", { status: 503 }));
    const result = await loadVehicles(translink, { env, fetchImpl: failing, lookups });
    expect(result).toMatchObject({ ok: false, kind: "upstream" });
    if (result.ok) return;
    expect(result.message).toContain("TransLink");
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(JSON.stringify(result)).not.toContain("gtfsapi");
  });

  it("reports an agency without realtime as not found, without fetching", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const noRealtime: AgencyConfig = { ...translink, realtime: null };
    const result = await loadVehicles(noRealtime, { env, fetchImpl, lookups });
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports unexpected errors generically", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const broken = async () => {
        throw new Error("ENOENT data/gtfs/translink/trips.json");
      };
      const result = await loadVehicles(translink, { env, fetchImpl: feedFetch, lookups: broken });
      expect(result).toEqual({ ok: false, kind: "internal", message: "Failed to build TransLink vehicle data" });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("vehiclesResultToResponse", () => {
  it("returns 200 JSON for success", async () => {
    const res = vehiclesResultToResponse({ ok: true, data: { generatedAt: 1, feedTimestamp: 2, vehicles: [] } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ generatedAt: 1, feedTimestamp: 2, vehicles: [] });
  });

  it("maps errors to 404 / 500 / 502", async () => {
    const notFound = vehiclesResultToResponse({ ok: false, kind: "not_found", message: "n" });
    const missing = vehiclesResultToResponse({ ok: false, kind: "missing_api_key", message: "m" });
    const upstream = vehiclesResultToResponse({ ok: false, kind: "upstream", message: "u" });
    const internal = vehiclesResultToResponse({ ok: false, kind: "internal", message: "i" });
    expect([notFound.status, missing.status, upstream.status, internal.status]).toEqual([404, 500, 502, 500]);
    expect(await upstream.json()).toEqual({ error: "u" });
  });
});
