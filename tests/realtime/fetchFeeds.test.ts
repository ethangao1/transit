import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RealtimeConfig } from "../../lib/agencies";
import {
  decodeFeed,
  FeedFetchError,
  feedUrl,
  fetchFeed,
  fetchFeeds,
  getApiKey,
  MissingApiKeyError,
} from "../../lib/realtime/fetchFeeds";
import { summarizeFeeds, toNum } from "../../lib/realtime/summarize";

const fixtures = path.join(import.meta.dirname, "../fixtures/realtime/translink");
const positionBytes = new Uint8Array(readFileSync(path.join(fixtures, "positions.pb")));
const tripUpdateBytes = new Uint8Array(readFileSync(path.join(fixtures, "tripupdates.pb")));
const SECRET = "test-secret-key-123";
const env = { TEST_FEED_KEY: SECRET };

const keyed: RealtimeConfig = {
  positions: "https://feeds.example.com/positions",
  tripUpdates: "https://feeds.example.com/trips?format=pb",
  auth: { type: "query", param: "apikey", envVar: "TEST_FEED_KEY" },
};
const headerKeyed: RealtimeConfig = {
  positions: "https://header.example.com/positions",
  tripUpdates: "https://header.example.com/trips",
  auth: { type: "header", header: "apikey", envVar: "TEST_FEED_KEY" },
};
const open: RealtimeConfig = {
  positions: "https://open.example.com/vehicles",
  tripUpdates: "https://open.example.com/trips",
  auth: { type: "none" },
};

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
  it("reads the named env var, trimmed", () => {
    expect(getApiKey("TEST_FEED_KEY", { TEST_FEED_KEY: ` ${SECRET} ` })).toBe(SECRET);
  });

  it("throws MissingApiKeyError naming the env var when unset or blank", () => {
    expect(() => getApiKey("TEST_FEED_KEY", {})).toThrow(MissingApiKeyError);
    expect(() => getApiKey("TEST_FEED_KEY", { TEST_FEED_KEY: "  " })).toThrow("TEST_FEED_KEY is not set");
  });
});

describe("feedUrl", () => {
  it("adds the key as a query parameter for query auth", () => {
    expect(feedUrl(keyed, "positions", env)).toBe(`https://feeds.example.com/positions?apikey=${SECRET}`);
    expect(feedUrl(keyed, "tripUpdates", env)).toBe(`https://feeds.example.com/trips?format=pb&apikey=${SECRET}`);
  });

  it("encodes the key", () => {
    expect(feedUrl(keyed, "positions", { TEST_FEED_KEY: "a b&c" })).toBe("https://feeds.example.com/positions?apikey=a+b%26c");
  });

  it("uses the URL unchanged when there is no auth", () => {
    expect(feedUrl(open, "positions", {})).toBe("https://open.example.com/vehicles");
    expect(feedUrl(open, "tripUpdates", {})).toBe("https://open.example.com/trips");
  });

  it("throws MissingApiKeyError for query auth without a key", () => {
    const err = (() => {
      try {
        feedUrl(keyed, "positions", {});
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(MissingApiKeyError);
    expect((err as MissingApiKeyError).envVar).toBe("TEST_FEED_KEY");
  });
});

describe("fetchFeed", () => {
  it("requests the feed URL with the key and decodes the response", async () => {
    const fetchImpl = mockFetch(async () => okResponse(positionBytes));
    const feed = await fetchFeed(keyed, "positions", { env, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls[0][0]).toBe(`${keyed.positions}?apikey=${SECRET}`);
    expect(feed.entity.length).toBeGreaterThan(0);
  });

  it("throws FeedFetchError on an HTTP error, naming the agency but not the key or URL", async () => {
    const fetchImpl = mockFetch(async () => new Response("denied", { status: 403 }));
    const err = await fetchFeed(keyed, "positions", { agencyName: "Test Transit", env, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedFetchError);
    expect(err.status).toBe(403);
    expect(err.message).toBe("Test Transit positions feed failed: HTTP 403");
    expect(err.message).not.toContain(SECRET);
    expect(err.message).not.toContain("example.com");
  });

  it("throws FeedFetchError on a network error, without the key in the message", async () => {
    const fetchImpl = mockFetch(async (url) => {
      throw new TypeError(`fetch failed for ${String(url)}`);
    });
    const err = await fetchFeed(keyed, "tripUpdates", { env, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedFetchError);
    expect(err.status).toBeNull();
    expect(err.message).not.toContain(SECRET);
    expect(err.message).not.toContain("example.com");
  });

  it("throws FeedFetchError when the body isn't a GTFS-realtime feed", async () => {
    const fetchImpl = mockFetch(async () => new Response("<html>maintenance</html>", { status: 200 }));
    await expect(fetchFeed(keyed, "positions", { env, fetchImpl })).rejects.toBeInstanceOf(FeedFetchError);
  });
});

describe("header auth", () => {
  it("sends the key in the header and leaves the URL key-free", async () => {
    const fetchImpl = mockFetch(async () => okResponse(positionBytes));
    await fetchFeed(headerKeyed, "positions", { env, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(headerKeyed.positions);
    expect(String(url)).not.toContain(SECRET);
    expect(init?.headers).toEqual({ apikey: SECRET });
    expect(feedUrl(headerKeyed, "tripUpdates", env)).toBe(headerKeyed.tripUpdates);
  });

  it("keeps the key out of HTTP error messages", async () => {
    const fetchImpl = mockFetch(async () => new Response("denied", { status: 400 }));
    const err = await fetchFeed(headerKeyed, "positions", { env, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(FeedFetchError);
    expect(err.message).not.toContain(SECRET);
  });

  it("throws MissingApiKeyError before any request when the key is unset", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchFeeds(headerKeyed, { env: {}, fetchImpl })).rejects.toBeInstanceOf(MissingApiKeyError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("fetchFeeds", () => {
  it("fetches both feeds", async () => {
    const fetchImpl = mockFetch(async (url) =>
      okResponse(String(url).startsWith(keyed.positions) ? positionBytes : tripUpdateBytes),
    );
    const { positions, tripUpdates } = await fetchFeeds(keyed, { env, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(positions.entity[0].vehicle).toBeTruthy();
    expect(tripUpdates.entity[0].tripUpdate).toBeTruthy();
  });

  it("fetches feeds that need no key", async () => {
    const fetchImpl = mockFetch(async (url) =>
      okResponse(String(url) === open.positions ? positionBytes : tripUpdateBytes),
    );
    await fetchFeeds(open, { env: {}, fetchImpl });
    expect(fetchImpl.mock.calls.map(([url]) => url).sort()).toEqual([open.positions, open.tripUpdates].sort());
  });

  it("throws MissingApiKeyError before any request when no key is configured", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchFeeds(keyed, { env: {}, fetchImpl })).rejects.toBeInstanceOf(MissingApiKeyError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
