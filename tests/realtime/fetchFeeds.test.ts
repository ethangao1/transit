import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  decodeFeed,
  FEED_URLS,
  FeedFetchError,
  fetchFeed,
  fetchFeeds,
  getApiKey,
  MissingApiKeyError,
} from "../../lib/realtime/fetchFeeds";
import { summarizeFeeds, toNum } from "../../lib/realtime/summarize";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime");
const positionBytes = new Uint8Array(readFileSync(path.join(fixtures, "positions.pb")));
const tripUpdateBytes = new Uint8Array(readFileSync(path.join(fixtures, "tripupdates.pb")));
const SECRET = "test-secret-key-123";

const okResponse = (bytes: Uint8Array) => new Response(new Blob([new Uint8Array(bytes)]), { status: 200 });
type FetchArgs = Parameters<typeof fetch>;
const mockFetch = (impl: (...args: FetchArgs) => Promise<Response>) => vi.fn<typeof fetch>(impl);

describe("decodeFeed on saved TransLink samples", () => {
  const positions = decodeFeed(positionBytes);
  const tripUpdates = decodeFeed(tripUpdateBytes);
  const summary = summarizeFeeds(positions, tripUpdates);

  it("decodes vehicle positions with the fields the merge needs", () => {
    expect(summary.positions.vehicles).toBeGreaterThan(0);
    const n = summary.positions.vehicles;
    expect(summary.positions.withPosition).toBe(n);
    expect(summary.positions.withTripId).toBe(n);
    expect(summary.positions.withRouteId).toBe(n);
    expect(summary.positions.withVehicleId).toBe(n);
    expect(summary.positions.withTimestamp).toBe(n);
    expect(summary.positions.withCurrentStopSequence).toBe(n);
  });

  it("decodes trip updates with stop-level delay values", () => {
    expect(summary.tripUpdates.tripUpdates).toBeGreaterThan(0);
    expect(summary.tripUpdates.stopTimeUpdates).toBeGreaterThan(0);
    expect(summary.tripUpdates.arrivalDelay).toBeGreaterThan(0);
    expect(summary.tripUpdates.withStopSequence).toBe(summary.tripUpdates.stopTimeUpdates);
  });

  it("matches most vehicles to a trip update by trip_id", () => {
    expect(summary.positions.withTripUpdate / summary.positions.vehicles).toBeGreaterThan(0.5);
  });

  it("decodes int64 timestamps to plausible epoch seconds", () => {
    const ts = toNum(positions.header?.timestamp);
    expect(ts).toBeGreaterThan(1_700_000_000);
    expect(ts).toBeLessThan(2_100_000_000);
  });
});

describe("toNum", () => {
  it("converts numbers, numeric strings and Long-like objects", () => {
    expect(toNum(5)).toBe(5);
    expect(toNum("1795058146")).toBe(1795058146);
    expect(toNum({ valueOf: () => 42 })).toBe(42);
    expect(toNum(null)).toBeNull();
    expect(toNum(undefined)).toBeNull();
    expect(toNum("abc")).toBeNull();
  });
});

describe("getApiKey", () => {
  it("reads TRANSLINK_API_KEY", () => {
    expect(getApiKey({ TRANSLINK_API_KEY: ` ${SECRET} ` })).toBe(SECRET);
  });

  it("throws MissingApiKeyError when unset or blank", () => {
    expect(() => getApiKey({})).toThrow(MissingApiKeyError);
    expect(() => getApiKey({ TRANSLINK_API_KEY: "  " })).toThrow(MissingApiKeyError);
  });
});

describe("fetchFeed", () => {
  it("requests the feed URL with the key and decodes the response", async () => {
    const fetchImpl = mockFetch(async () => okResponse(positionBytes));
    const feed = await fetchFeed("positions", { apiKey: SECRET, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls[0][0]).toBe(`${FEED_URLS.positions}?apikey=${SECRET}`);
    expect(feed.entity.length).toBeGreaterThan(0);
  });

  it("throws FeedFetchError on an HTTP error, without the key in the message", async () => {
    const fetchImpl = mockFetch(async () => new Response("denied", { status: 403 }));
    const err = await fetchFeed("positions", { apiKey: SECRET, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedFetchError);
    expect(err.status).toBe(403);
    expect(err.message).not.toContain(SECRET);
  });

  it("throws FeedFetchError on a network error, without the key in the message", async () => {
    const fetchImpl = mockFetch(async (url) => {
      throw new TypeError(`fetch failed for ${String(url)}`);
    });
    const err = await fetchFeed("tripUpdates", { apiKey: SECRET, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedFetchError);
    expect(err.status).toBeNull();
    expect(err.message).not.toContain(SECRET);
  });

  it("throws FeedFetchError when the body isn't a GTFS-realtime feed", async () => {
    const fetchImpl = mockFetch(async () => new Response("<html>maintenance</html>", { status: 200 }));
    await expect(fetchFeed("positions", { apiKey: SECRET, fetchImpl })).rejects.toBeInstanceOf(FeedFetchError);
  });
});

describe("fetchFeeds", () => {
  it("fetches both feeds", async () => {
    const fetchImpl = mockFetch(async (url) =>
      okResponse(String(url).startsWith(FEED_URLS.positions) ? positionBytes : tripUpdateBytes),
    );
    const { positions, tripUpdates } = await fetchFeeds({ apiKey: SECRET, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(positions.entity[0].vehicle).toBeTruthy();
    expect(tripUpdates.entity[0].tripUpdate).toBeTruthy();
  });

  it("throws MissingApiKeyError before any request when no key is configured", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    vi.stubEnv("TRANSLINK_API_KEY", "");
    try {
      await expect(fetchFeeds({ fetchImpl })).rejects.toBeInstanceOf(MissingApiKeyError);
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
