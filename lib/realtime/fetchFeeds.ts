// Fetches and decodes TransLink's GTFS-realtime feeds.
// Plain TypeScript, no Next.js imports, so a standalone push server can reuse it.
import GtfsRealtimeBindings from "gtfs-realtime-bindings";

export type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;

export const FEED_URLS = {
  positions: "https://gtfsapi.translink.ca/v3/gtfsposition",
  tripUpdates: "https://gtfsapi.translink.ca/v3/gtfsrealtime",
} as const;

export type FeedName = keyof typeof FEED_URLS;

/** Thrown when the API key is not configured. Maps to HTTP 500. */
export class MissingApiKeyError extends Error {
  constructor() {
    super("TRANSLINK_API_KEY is not set");
    this.name = "MissingApiKeyError";
  }
}

/** Thrown when TransLink can't be reached or returns a bad response. Maps to HTTP 502. */
export class FeedFetchError extends Error {
  constructor(
    readonly feed: FeedName,
    readonly status: number | null,
    detail: string,
  ) {
    // Never include the request URL: it contains the API key.
    super(`TransLink ${feed} feed failed: ${detail}`);
    this.name = "FeedFetchError";
  }
}

/** Decodes a GTFS-realtime protobuf payload. */
export function decodeFeed(bytes: Uint8Array): FeedMessage {
  return GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(bytes);
}

export function getApiKey(env: Record<string, string | undefined> = process.env): string {
  const key = env.TRANSLINK_API_KEY?.trim();
  if (!key) throw new MissingApiKeyError();
  return key;
}

export interface FetchOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Downloads one feed's raw protobuf bytes. */
export async function fetchFeedBytes(feed: FeedName, options: FetchOptions = {}): Promise<Uint8Array> {
  const apiKey = options.apiKey ?? getApiKey();
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = `${FEED_URLS[feed]}?apikey=${encodeURIComponent(apiKey)}`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      cache: "no-store",
    });
  } catch (err) {
    const reason = err instanceof Error ? err.name : "network error";
    throw new FeedFetchError(feed, null, reason);
  }
  if (!res.ok) throw new FeedFetchError(feed, res.status, `HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Downloads and decodes one feed. */
export async function fetchFeed(feed: FeedName, options: FetchOptions = {}): Promise<FeedMessage> {
  const bytes = await fetchFeedBytes(feed, options);
  try {
    return decodeFeed(bytes);
  } catch {
    throw new FeedFetchError(feed, null, "response is not a valid GTFS-realtime feed");
  }
}

/** Downloads and decodes both feeds in parallel. */
export async function fetchFeeds(
  options: FetchOptions = {},
): Promise<{ positions: FeedMessage; tripUpdates: FeedMessage }> {
  const apiKey = options.apiKey ?? getApiKey();
  const [positions, tripUpdates] = await Promise.all([
    fetchFeed("positions", { ...options, apiKey }),
    fetchFeed("tripUpdates", { ...options, apiKey }),
  ]);
  return { positions, tripUpdates };
}
