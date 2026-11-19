import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { GtfsLookups } from "../../lib/gtfs/lookups";
import { FEED_URLS } from "../../lib/realtime/fetchFeeds";
import { loadVehicles, vehiclesResultToResponse } from "../../lib/realtime/loadVehicles";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime");
const positionBytes = readFileSync(path.join(fixtures, "positions.pb"));
const tripUpdateBytes = readFileSync(path.join(fixtures, "tripupdates.pb"));
const SECRET = "test-secret-key-123";

const lookups = async (): Promise<GtfsLookups> => ({
  routes: {},
  trips: {},
  meta: { feedVersion: "T", feedStartDate: "", feedEndDate: "", builtAt: "" },
});

const feedFetch = vi.fn<typeof fetch>(async (url) =>
  new Response(new Blob([String(url).startsWith(FEED_URLS.positions) ? positionBytes : tripUpdateBytes])),
);

describe("loadVehicles", () => {
  it("returns vehicles with timestamps on success", async () => {
    const result = await loadVehicles({ apiKey: SECRET, fetchImpl: feedFetch, lookups, now: () => 1234 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.generatedAt).toBe(1234);
    expect(result.data.feedTimestamp).toBeGreaterThan(1_700_000_000);
    expect(result.data.vehicles.length).toBeGreaterThan(0);
    // Unknown routes in these empty lookups still produce vehicles.
    expect(result.data.vehicles[0].routeShortName).toBeNull();
  });

  it("reports a missing API key", async () => {
    vi.stubEnv("TRANSLINK_API_KEY", "");
    try {
      const result = await loadVehicles({ fetchImpl: feedFetch, lookups });
      expect(result).toEqual({ ok: false, kind: "missing_api_key", message: expect.any(String) });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reports upstream failures without the key", async () => {
    const failing = vi.fn<typeof fetch>(async () => new Response("down", { status: 503 }));
    const result = await loadVehicles({ apiKey: SECRET, fetchImpl: failing, lookups });
    expect(result).toMatchObject({ ok: false, kind: "upstream" });
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("reports unexpected errors generically", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const broken = async () => {
        throw new Error("ENOENT data/gtfs/trips.json");
      };
      const result = await loadVehicles({ apiKey: SECRET, fetchImpl: feedFetch, lookups: broken });
      expect(result).toEqual({ ok: false, kind: "internal", message: "Failed to build vehicle data" });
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

  it("maps errors to 500 / 502", async () => {
    const missing = vehiclesResultToResponse({ ok: false, kind: "missing_api_key", message: "m" });
    const upstream = vehiclesResultToResponse({ ok: false, kind: "upstream", message: "u" });
    const internal = vehiclesResultToResponse({ ok: false, kind: "internal", message: "i" });
    expect([missing.status, upstream.status, internal.status]).toEqual([500, 502, 500]);
    expect(await upstream.json()).toEqual({ error: "u" });
  });
});
