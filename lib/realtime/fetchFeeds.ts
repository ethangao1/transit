// Fetches and decodes an agency's GTFS-realtime feeds, using the URLs and auth from its config.
// Plain TypeScript, no Next.js imports, so a standalone push server can reuse it.
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { RealtimeConfig } from "../agencies/types";

export type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;

/** The feeds the map uses. */
export type FeedName = "positions" | "tripUpdates";

type Env = Record<string, string | undefined>;

/** Thrown when the agency's API key env var is not set. Maps to HTTP 500. */
export class MissingApiKeyError extends Error {
  constructor(readonly envVar: string) {
    super(`${envVar} is not set`);
    this.name = "MissingApiKeyError";
  }
}

/** Thrown when a feed can't be reached or returns a bad response. Maps to HTTP 502. */
export class FeedFetchError extends Error {
  constructor(
    readonly agencyName: string,
    readonly feed: FeedName,
    readonly status: number | null,
    detail: string,
  ) {
    // Never include the request URL: it may contain the API key.
    super(`${agencyName} ${feed} feed failed: ${detail}`);
    this.name = "FeedFetchError";
  }
}

/** Decodes a GTFS-realtime protobuf payload. */
export function decodeFeed(bytes: Uint8Array): FeedMessage {
  return GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(bytes);
}

/** Value of `envVar`, trimmed. Throws MissingApiKeyError when unset or blank. */
export function getApiKey(envVar: string, env: Env = process.env): string {
  const key = env[envVar]?.trim();
  if (!key) throw new MissingApiKeyError(envVar);
  return key;
}

/**
 * Request URL for one feed: with `auth.type === "query"`, the key from the env var is added as a
 * query parameter; with "header" or "none", the URL is used as is. Throws MissingApiKeyError when needed.
 */
export function feedUrl(realtime: RealtimeConfig, feed: FeedName, env: Env = process.env): string {
  return feedRequest(realtime, feed, env).url;
}

/**
 * URL and headers for one feed request. The key goes in the URL ("query") or in a header
 * ("header"). Throws MissingApiKeyError when the key's env var isn't set.
 */
export function feedRequest(
  realtime: RealtimeConfig,
  feed: FeedName,
  env: Env = process.env,
): { url: string; headers: Record<string, string> } {
  const base = realtime[feed];
  const { auth } = realtime;
  if (auth.type === "none") return { url: base, headers: {} };
  const key = getApiKey(auth.envVar, env);
  if (auth.type === "header") return { url: base, headers: { [auth.header]: key } };
  const url = new URL(base);
  url.searchParams.set(auth.param, key);
  return { url: url.toString(), headers: {} };
}

export interface FetchOptions {
  /** Used in error messages. Defaults to "Realtime". */
  agencyName?: string;
  /** Where API keys are read from. Defaults to process.env. */
  env?: Env;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Downloads one feed's raw protobuf bytes. */
export async function fetchFeedBytes(
  realtime: RealtimeConfig,
  feed: FeedName,
  options: FetchOptions = {},
): Promise<Uint8Array> {
  const agencyName = options.agencyName ?? "Realtime";
  const fetchImpl = options.fetchImpl ?? fetch;
  const { url, headers } = feedRequest(realtime, feed, options.env);

  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      cache: "no-store",
    });
  } catch (err) {
    const reason = err instanceof Error ? err.name : "network error";
    throw new FeedFetchError(agencyName, feed, null, reason);
  }
  if (!res.ok) throw new FeedFetchError(agencyName, feed, res.status, `HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Downloads and decodes one feed. */
export async function fetchFeed(
  realtime: RealtimeConfig,
  feed: FeedName,
  options: FetchOptions = {},
): Promise<FeedMessage> {
  const bytes = await fetchFeedBytes(realtime, feed, options);
  try {
    return decodeFeed(bytes);
  } catch {
    throw new FeedFetchError(options.agencyName ?? "Realtime", feed, null, "response is not a valid GTFS-realtime feed");
  }
}

/** Downloads and decodes the positions and trip updates feeds in parallel. */
export async function fetchFeeds(
  realtime: RealtimeConfig,
  options: FetchOptions = {},
): Promise<{ positions: FeedMessage; tripUpdates: FeedMessage }> {
  // Build one request first so a missing key fails before any request is made.
  feedRequest(realtime, "positions", options.env);
  const [positions, tripUpdates] = await Promise.all([
    fetchFeed(realtime, "positions", options),
    fetchFeed(realtime, "tripUpdates", options),
  ]);
  return { positions, tripUpdates };
}
