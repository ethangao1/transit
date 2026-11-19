# TransLink Live Map: Plan and Specification

This is the project's living spec. Update it as decisions are made or findings come in.

## Problem Statement

Build a Next.js app that shows every TransLink route on a map, plus live vehicle positions. Each vehicle shows its route number, destination (headsign), vehicle info and delay. Route shapes come from the static GTFS in `/google_transit`. Live data comes from two GTFS-realtime feeds.

## Requirements

- Draw all routes for all modes (bus, SkyTrain, SeaBus, West Coast Express), with an on/off toggle per mode.
- HandyDART (route_type 715, on-demand) is excluded from the map and the whole project. The build drops the route and its trips (`EXCLUDED_ROUTE_TYPES` in `scripts/gtfs/routes.ts`).
- Show live vehicles. Clicking one opens a popup with route number, headsign, vehicle ID or label, delay, and how long ago the position was reported.
- Get delay from the trip-updates feed and match it to the position feed by trip_id:
  - Positions: `https://gtfsapi.translink.ca/v3/gtfsposition?apikey=[TRANSLINK_API_KEY]`
  - Trip updates: `https://gtfsapi.translink.ca/v3/gtfsrealtime?apikey=[TRANSLINK_API_KEY]`
- Turn the static GTFS into compact files with a script (`npm run gtfs:build`) that stays in the repo, so it can be rerun when TransLink publishes new data.
- For now, clients poll a Next.js route handler every ~15 s. The API key stays on the server. A separate push server will replace polling later, so the fetch-and-merge logic must be plain, framework-independent modules.
- Basemap: OpenFreeMap (`https://tiles.openfreemap.org/styles/liberty`, no key).
- Tests: Vitest unit tests only. No Playwright for now.
- The value of `TRANSLINK_API_KEY` is never printed, logged or committed. `.env*` is gitignored.
- **Legal: TransLink data notice.** TransLink requires that this exact text be *prominently displayed* on the site:

  > Route and arrival data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.

  Rules:
  - Use the text exactly as given, with no rewording. Keep it in one constant, `TRANSLINK_NOTICE` in `lib/attribution.ts`, and don't retype it anywhere else.
  - Render it in the root layout (`app/layout.tsx`), so every page shows it, including future pages such as stops and the Time Machine.
  - It must be readable and visible without user interaction. Don't hide it in a collapsed menu, a tooltip or MapLibre's collapsible attribution control, and don't let the map, panels or popups cover it. A fixed footer bar below the map works.
  - Normal readable size and contrast: no tiny grey text, and it must pass WCAG AA contrast.
  - The map's own basemap attribution (OpenFreeMap / © OpenStreetMap contributors) is a separate requirement and stays visible as well.

## Future Goals (not in scope now, but don't block them)

1. Bus stops with their live upcoming arrivals.
2. Routes coloured by actual current frequency.
3. The actual route (shape) each vehicle is following.
4. Interpolated and extrapolated vehicle positions, possibly using averages from past data.
5. A "Time Machine" to view schedules and vehicle positions at a different time.

Design choices that keep these possible without building them now:

- `lib/gtfs/*` and `lib/realtime/*` must not import from `next`. They are plain TypeScript the future push server can import directly. Next-specific code (route handler, `'use cache'`) lives only in `app/`.
- `trips.json` includes `shapeId` and `serviceId` from the start. Goal 3 needs `shapeId`; goal 5 needs `serviceId` together with `calendar.txt`.
- Vehicle records carry `tripId`, `shapeId`, `timestamp` and `bearing` (goals 3 and 4).
- Route GeoJSON features use `routeId` as the feature `id`, so goal 2 can colour routes with MapLibre feature-state without rebuilding the file.
- The build script is split into separate stages (routes, trips, shapes), so stages for stops and stop_times (goals 1 and 5) can be added later without rewriting it.
- The merge step keeps trip updates indexed by trip_id in its own function (`indexTripUpdates`), so per-stop arrivals in goal 1 can reuse it.
- Not done now: saving realtime history (needed by goals 4 and 5). Designed when those goals start.

## Background

- `/google_transit/*.txt` files are CSVs. Some fields may be quoted, so `csv-parse` is used instead of splitting on commas.
- Columns:
  - `routes.txt`: route_id, agency_id, route_short_name, route_long_name, route_desc, route_type, route_url, route_color, route_text_color. Most bus routes have an empty `route_color`. RapidBus (R1–R6), the 99 B-Line and SkyTrain lines have colours. Bus short names are zero-padded (e.g. `002`). SkyTrain routes have an empty short name and use the long name (e.g. "Expo Line").
  - `trips.txt`: route_id, service_id, trip_id, trip_headsign, trip_short_name, direction_id, block_id, shape_id, wheelchair_accessible, bikes_allowed.
  - `shapes.txt`: shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence, shape_dist_traveled. Sequence numbers have gaps and must be sorted as numbers.
  - `feed_info.txt`: feed_version `26SEP_20261113`, valid 20260907–20270103. Copied into output metadata.
- `stop_times.txt` isn't needed yet; delay comes from the realtime feed.
- GTFS-realtime (https://gtfs.org/documentation/realtime/reference/): both feeds are protobuf `FeedMessage`s, decoded with `gtfs-realtime-bindings`. 64-bit fields decode as `Long` objects; convert with `Number()`.
  - Delay can be set per stop (`StopTimeUpdate.arrival/departure.delay`) or per trip (`TripUpdate.delay`, experimental). Stop-level wins.
  - Some feeds send only absolute `time`. Task 4 checks which format TransLink uses. If only `time`, stop and ask.
- Next 16.4 with `cacheComponents: true`: a GET route handler can call a helper marked `'use cache'` with a short `cacheLife`, so all clients share one upstream fetch per window. `'use cache'` must go in a helper, not the handler body. Check the exact `cacheLife` API in `node_modules/next/dist/docs/` before Task 6.
- `maplibre-gl` ^6.19.0 is installed. Check its bundled types before Task 3.

## Architecture

```mermaid
flowchart LR
  subgraph Offline["npm run gtfs:build (rerun on new GTFS)"]
    GT["google_transit/*.txt"] --> S["scripts/build-gtfs.ts"]
    S --> RG["public/gtfs/routes.geojson"]
    S --> LK["data/gtfs/routes.json + trips.json + meta.json"]
  end
  subgraph Server["Next.js server"]
    API["GET /api/vehicles"] --> C["getVehicles() 'use cache' ~15s"]
    C --> F["lib/realtime/fetchFeeds"]
    F --> TL1["/v3/gtfsposition"]
    F --> TL2["/v3/gtfsrealtime"]
    C --> M["lib/realtime/merge"]
    LK --> M
  end
  subgraph Browser
    MAP["MapLibre + OpenFreeMap"] --> RG
    MAP -- "poll 15s" --> API
  end
```

### Directory structure (target)

```
scripts/
  build-gtfs.ts            # entry: reads files, runs stages, writes outputs (input/output dirs as args)
  fetch-feed-sample.ts     # Task 4
  gtfs/
    csv.ts                 # csv-parse wrapper (header row → objects)
    routes.ts              # parseRoutes, routeTypeToMode, normalizeShortName
    trips.ts               # parseTrips
    build.ts               # buildGtfs(inputDir, outputDir): runs stages
    shapes.ts              # Task 2
lib/
  gtfs/types.ts            # shared types (Mode, RouteInfo, TripInfo, ...)
  gtfs/lookups.ts          # Task 5: load data/gtfs/*.json once per process
  realtime/fetchFeeds.ts   # Task 4
  realtime/merge.ts        # Task 5
app/
  api/vehicles/route.ts    # Task 6
  components/TransitMap.tsx  # Task 3+
data/gtfs/                 # generated, committed, server-only
public/gtfs/               # generated, committed, served to the browser
tests/
  fixtures/gtfs/           # tiny CSV fixtures
  fixtures/realtime/       # saved .pb samples (Task 4)
docs/PLAN.md
```

### Data formats

- `Mode` = `"bus" | "skytrain" | "rail" | "ferry" | "other"`. route_type mapping: 3→bus, 1→skytrain, 2→rail, 4→ferry, anything else→other. The build logs actual route_type counts.
- `data/gtfs/routes.json`: `Record<routeId, { routeId, shortName, longName, mode, color, textColor }>`.
  - `shortName` has leading zeros removed (`002` → `2`, `R5` stays). Empty → `longName`.
  - Default colours when `route_color` is empty: bus `#4a90d9`, skytrain `#0033a0`, rail `#7b2d8e`, ferry `#00838f`, other `#666666`. Default text colour `#ffffff`. Colours are `#`-prefixed.
- `data/gtfs/trips.json`: `Record<tripId, { routeId, headsign, directionId, shapeId, serviceId }>`. If too large, consider a compact/columnar format (report size first).
- `data/gtfs/meta.json`: `{ feedVersion, feedStartDate, feedEndDate, builtAt }`.
- `public/gtfs/routes.geojson` (Task 2): FeatureCollection, one MultiLineString per route. Feature `id` = routeId. Properties `{ routeId, shortName, longName, mode, color }`. Coordinates `[lon, lat]`, 5 decimals, duplicate shapes removed.
- Vehicle record (Task 5): `{ id, label, lat, lon, bearing, tripId, routeId, routeShortName, mode, headsign, shapeId, delaySec: number|null, timestamp }`. API returns `{ generatedAt, vehicles }`.

### Delay selection (Task 5)

1. Find the trip update for the vehicle: match on trip_id **and** vehicle id when the update names a vehicle (one trip_id can have two updates for two vehicles); otherwise trip_id alone.
2. If the trip is CANCELED, delay is `null`.
3. Take the first StopTimeUpdate with `stop_sequence >= vehicle.current_stop_sequence` that has a delay (SKIPPED stops have no arrival/departure, so skip them); use its `arrival.delay`, then `departure.delay`.
4. Otherwise use `TripUpdate.delay` (TransLink doesn't currently send it; kept for spec compliance).
5. Otherwise `null`.

### Error handling

- Missing API key → 500 with a clear message.
- TransLink failure → 502. Error responses never contain the key.
- Failed poll → browser keeps last vehicles, marked stale.
- Unknown trip_id → vehicle still shown, using realtime route_id plus whatever static route info exists.

## Task Breakdown

### Task 1: Set up Vitest and build the route and trip lookups — DONE (see Findings)

- `npm run gtfs:build` writes `data/gtfs/routes.json`, `trips.json`, `meta.json`.
- Dev deps `vitest`, `tsx`, `csv-parse`; scripts `test`, `gtfs:build`; `vitest.config.mts`.
- HandyDART route and trips are excluded.
- Pure functions in `scripts/gtfs/`; shared types in `lib/gtfs/types.ts`.
- Build logs route counts per mode and route_type, trip count, output sizes.
- Tests: mode mapping, short names, default colours, quoted CSV fields, trip fields, end-to-end build on fixtures.

### Task 2: Build the route shapes GeoJSON — DONE (see Findings)

- Stream `shapes.txt`, group by shape_id, sort by `shape_pt_sequence` numerically.
- Collect each route's unique shape_ids from trips; MultiLineString per route, `id` = routeId, 5-decimal coordinates. Log file size.
- Tests: ordering with gaps/out-of-order, dedup, `[lon, lat]`, properties and id.

### Task 3: Map page with the routes layer — DONE (see Findings)

- Client component `app/components/TransitMap.tsx`, maplibre-gl + CSS, OpenFreeMap liberty, centre (-123.1, 49.25) zoom 10.
- Line layer from `routes.geojson` coloured by `color`, thicker SkyTrain. Use `promoteId: "routeId"` on the source. Clean up on unmount. Update metadata in `layout.tsx`.
- Add the TransLink data notice (see Requirements): `lib/attribution.ts` exports `TRANSLINK_NOTICE`, and `app/layout.tsx` renders it in a fixed footer that the map sits above, not under. Keep the basemap's OpenStreetMap attribution visible.
- Test: a Vitest unit test asserts `TRANSLINK_NOTICE` equals the required text exactly. Manual check: the notice is visible on load at desktop and phone widths, and no popup or panel covers it.
- Read bundled Next docs on client components under `cacheComponents` first. Manual browser check.

### Task 4: Fetch and decode the realtime feeds, and save a sample — DONE (see Findings)

- `lib/realtime/fetchFeeds.ts` with pure `decodeFeed(bytes)`; `npm run feed:sample` writes `tests/fixtures/realtime/positions.pb` and `tripupdates.pb` (load `.env` via Node `--env-file`).
- Add `gtfs-realtime-bindings`. Never log the key. Record which delay fields TransLink sends here; if only `time`, stop and ask.
- Tests: decode fixtures, >0 vehicles and trip updates, required fields present.

### Task 5: Merge logic and delay selection — DONE

- `lib/realtime/merge.ts`: `indexTripUpdates`, `buildVehicles(positions, tripUpdates, lookups)`; `lib/gtfs/lookups.ts` loads JSON once per process.
- Tests: stop-level delay, trip-level fallback, `null`, negative delay, unknown trip, missing position, real fixtures.

### Task 6: `/api/vehicles` route handler with shared caching — DONE

- `lib/realtime/loadVehicles.ts` (framework-free): fetch + merge, returns `{ ok, data }` or `{ ok: false, kind }` instead of throwing, so errors survive `'use cache'` serialization. `vehiclesResultToResponse` maps kinds to 200 / 500 (missing key, internal) / 502 (upstream), `Cache-Control: no-store`.
- `app/api/vehicles/getVehicles.ts`: `'use cache'` + `cacheLife({ stale: 15, revalidate: 15, expire: 60 })`. `expire` under 5 minutes keeps it out of build-time prerendering (route shows as `ƒ` Dynamic), so builds never call TransLink. Errors are cached for the same window, so an outage doesn't multiply upstream requests.
- Verified with `next start`: two requests 5 s apart returned the same `generatedAt` (2nd in ~8 ms); after 15 s fresh data. Response has no key.
- Response also includes `feedTimestamp` (position feed header, epoch s). `generatedAt` is epoch ms.
- Deployment note: `getLookups()` reads `data/gtfs/*.json` from `process.cwd()` at runtime; standalone/serverless output may need `outputFileTracingIncludes` for `data/gtfs` (Task 9).

- `app/api/vehicles/route.ts` returning `{ generatedAt, vehicles }` via `'use cache'` helper `getVehicles()` (~15 s `cacheLife`). Feeds fetched in parallel. 500 missing key, 502 upstream failure.
- Tests: status mapping with `fetchFeeds` mocked; manual curl check of shared `generatedAt`.

### Task 7: Live vehicles on the map — DONE (minimal UI, not visually tested per AGENTS.md)

- `useVehicles` (polling, pause when hidden, keeps last data), `vehicleLayers.ts` (`vehiclesToGeoJson`, circle + label layers, labels from zoom 13 in `Noto Sans Bold` because the liberty glyph server only has Noto Sans), `StatusBadge`, `lib/realtime/format.ts` (`formatDelay`, `formatAge`, `isStale`, stale after 45 s).
- Vehicle layers are added last, above routes and basemap labels. Popup content is built with text nodes, so feed text can't inject HTML. Cancelled trips show "Trip cancelled".
- Status badge doesn't read the clock until mounted: Cache Components rejects `Date.now()` during prerendering.

- `useVehicles` hook: 15 s polling, pause when hidden, keep last good data, `lastUpdated`, `stale`.
- GeoJSON source updated with `setData`; circle layer by mode; route labels at higher zoom; popup on click; status badge.
- Pure `formatDelay`: within ±60 s "On time", else "N min late"/"N min early", `null` "No data".
- Tests: `formatDelay`, vehicles-to-GeoJSON.

### Task 8: Per-mode toggles and README — DONE (minimal UI, not visually tested per AGENTS.md)

- `app/page.tsx` imports `data/gtfs/routes.json` on the server and passes only the list of modes present to `TransitMap` (route data isn't in client bundles).
- `ModePanel` checkboxes; toggling calls `setFilter` on the four route tier layers (`tierFilterForModes`) and both vehicle layers (`vehicleFilterForModes`). No re-fetch.
- The selected-route layer is not mode-filtered, so a future selection stays visible when its mode is off. Revisit when selection is built.
- Vehicles whose route isn't in the static data ("unknown") are always shown.
- Panel sits inside the map area (bottom-left), which ends above the footer, so it can't cover the TransLink notice.

- Checkboxes per mode present in the data; `setFilter` on route and vehicle layers, no re-fetch.
- README setup steps (`.env`, `gtfs:build`, `feed:sample`, `test`). Note the TransLink notice requirement in the README so it isn't removed.
- Check that the mode panel doesn't cover the TransLink notice.
- Tests: filter-expression builder.

### Task 9 (later): GTFS download and build-time generation

- Raw feed `google_transit/` is gitignored (103 MB, replaced every few weeks; the agency download is the official copy).
- Add `npm run gtfs:download` to fetch TransLink's static GTFS zip into `google_transit/`. Before writing it, confirm the official download URL and TransLink's terms of use with the user; don't guess the URL.
- Once there's a deploy target, generate outputs at build time (`prebuild`: download → `gtfs:build` → `next build`), add `data/gtfs/` and `public/gtfs/` to `.gitignore` and stop committing them. Until then, generated files stay committed so a fresh clone runs without the raw feed.
- Test fixtures in `tests/fixtures/` stay committed.
- README: explain where the GTFS comes from and how to refresh it.

## Findings

### Setup (Task 1)

- Node v24.22.1, npm 12.2.1.
- `@types/node` raised from `^20` to `^24` so Vitest 5 installs (matches the Node version in use).
- npm blocked install scripts for `esbuild` (postinstall) and `fsevents`. Neither is needed: esbuild's platform binary installs as an optional dependency and works (verified with `tsx` and a direct `esbuild.transformSync`). `fsevents` only speeds up file watching on macOS, which `vitest run` doesn't use.
- Vitest config is `vitest.config.mts` (the package isn't `"type": "module"`; `.mts` avoids Vite's CommonJS warning).
- Tests use `import.meta.dirname` for fixture paths.

### GTFS data (feed 26SEP_20261113)

- CSV files use CRLF line endings and contain no quoted fields (the parser handles both anyway).
- Included routes: 237 (bus 232, skytrain 3, rail 1 = West Coast Express `WCE`, ferry 1 = SeaBus). Excluded: `HD` (HandyDART, route_type 715). No other route_types appear.
- Trips: 63,082 kept, 1 dropped (HandyDART). Every kept trip has a shape_id and a direction_id.
- Outputs: `routes.json` 31 KB, `trips.json` 7.3 MB, `meta.json` 121 B. Build peak memory ~170 MB; parsing in memory is fine, streaming not needed for trips.
- `trips.json` is larger than `trips.txt` (4.2 MB) because each record repeats its keys. It's server-only, so it's left as is. A columnar format could shrink it if the push server needs a smaller footprint.

### Route shapes (Task 2)

- `buildGtfs` now takes `{ inputDir, dataDir, publicDir, builtAt }`. CLI: `npm run gtfs:build [-- <inputDir> <dataDir> <publicDir>]`.
- `shapes.txt` is streamed (csv-parse stream API); only shapes used by kept trips are collected. Consecutive points that round to the same 5-decimal position are dropped.
- 1,068 shapes used; 89 merged because another shape on the same route had identical geometry. Reversed or partial variants are kept as separate lines (e.g. Expo Line has 23, 99 B-Line has 8).
- All 237 routes have geometry. 979 lines, 190,635 points. Bounds lon -123.42 to -122.30, lat 49.00 to 49.47.
- `public/gtfs/routes.geojson`: 4.0 MB raw, 447 KB gzipped. Features are ordered bus → ferry → rail → skytrain so rail draws on top by default.
- Feature `id` is the routeId **string**. MapLibre feature-state needs numeric ids, so use `promoteId: "routeId"` on the source (Task 3, future goal 2).
- Build: under 1 s, peak memory ~250 MB.
- Possible later size reductions if load time matters: line simplification (Douglas-Peucker) or dropping overlapping partial variants. Not done now.

### Map page (Task 3)

- Files: `app/components/TransitMap.tsx` (client component), `app/components/routeLayers.ts` (source/layer definitions), `app/components/DataNotice.tsx` (footer), `lib/attribution.ts` (`TRANSLINK_NOTICE`).
- MapLibre is imported dynamically inside `useEffect`, so it never runs during server rendering; no `next/dynamic` / `ssr: false` needed. The page itself stays a static prerendered Server Component.
- **MapLibre v6 worker:** v6 is ESM-only (named exports, no default) and finds its web worker via `import.meta.url`. Under Turbopack that doesn't resolve to an http URL, so the map stayed blank with "Worker failed to load". Fix: `setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href)`, which Turbopack turns into a hashed `/_next/static/media/` asset. Works in both `next build`/`start` and `next dev`.
- MapLibre's CSS sets `position: relative` on the map container, which overrides an `absolute inset-0` class on the same element (0-height map). The container sits inside a separately positioned wrapper.
- Layers: `routes-bus` (thin, 75% opacity) and `routes-rapid` (SkyTrain, WCE, SeaBus; thicker, on top). Source uses `promoteId: "routeId"`.
- **Route layer tiers** (bottom → top), one MapLibre layer each in `routeLayers.ts`: regular buses (`routes-bus`), buses with their own colour (`routes-bus-custom`: RapidBus, 99), West Coast Express (`routes-rail`), SkyTrain and SeaBus (`routes-skytrain-ferry`), selected routes (`routes-selected`). The build adds `hasCustomColor` (true when routes.txt has a route_color) to routes.json and routes.geojson so the custom-colour tier doesn't depend on colour values.
- Selection (not built yet): `routes-selected` starts with a filter matching nothing. Selecting routes later = `map.setFilter(ROUTE_LAYER_IDS.selected, selectedRoutesFilter(ids))`; the route also stays in its tier underneath.
- Layer position: `routeLayerBeforeId()` inserts routes before the first label layer that follows the basemap's last non-label layer. In the liberty style that's above roads, bridges, 3D buildings and boundaries, and below water/POI/street/place labels. (The first version used the first symbol layer, which in liberty is a one-way-arrow layer between roads and bridges, so bridges drew over the routes.)
- Layout: `body` is a full-viewport flex column; the page fills the space above the `DataNotice` footer, so the map, its controls and future popups can't overlap the notice. Notice is `zinc-50` on `zinc-900` (well above WCAG AA), 13–14 px.
- Basemap credit ("OpenFreeMap © OpenMapTiles Data from OpenStreetMap") comes from OpenFreeMap's TileJSON and is shown expanded (`attributionControl: { compact: false }`). Its text colour is pinned in `globals.css`, because in dark mode it inherited the light body text colour and was unreadable on MapLibre's white box.
- Verified with headless Chrome screenshots at 1440×900 and 390×844, light and dark mode: routes render, notice visible below the map (desktop one line, phone four lines), basemap credit readable. Only console messages are warnings from OpenFreeMap's style (US highway shield filters), not from this app.
- Gotcha: a Turbopack build once reused a stale CSS cache and dropped a `globals.css` change. `rm -rf .next` before `npm run build` fixed it. If a CSS change doesn't show up, clear `.next`.
- `public/gtfs/routes.geojson` (4 MB) is served uncompressed by `next start`; a CDN or reverse proxy in front should gzip it (447 KB). Revisit with deployment (Task 9).

### Realtime feeds (Task 4)

- **Node 24.22.3 or later is required** (`gtfs-realtime-bindings` 3.0.0 `engines`; November 2026 Node security release). Installed via nvm; npm is now 11.19.1. Shells that still put 24.22.1 first on PATH need `nvm use 24.22.3` or a restart.
- Files: `lib/realtime/fetchFeeds.ts` (`decodeFeed`, `fetchFeedBytes`, `fetchFeed`, `fetchFeeds`, `getApiKey`, `MissingApiKeyError`, `FeedFetchError`), `lib/realtime/summarize.ts` (`toNum`, `summarizeFeeds`: counts which fields are populated), `scripts/fetch-feed-sample.ts`.
- `npm run feed:sample` loads `.env` with `tsx --env-file=.env`, saves `tests/fixtures/realtime/{positions,tripupdates}.pb`, and prints the field summary. Error messages never include the request URL or key; fetches time out after 10 s.
- Sample taken 2026-11-18 (~708 vehicles, 614 trip updates; 64 KB and 561 KB):
  - **Delay: TransLink sends both `delay` and `time`** on stop-level arrival and departure. No trip-level `TripUpdate.delay`, no `TripUpdate.timestamp`. No need for `stop_times.txt`.
  - **Only buses** appear in the position feed (708 bus, 0 SkyTrain/SeaBus/WCE). Mode toggles will only affect vehicles for buses; rail and ferry show routes only.
  - **No `bearing` or `speed`** on any vehicle. Vehicle records keep `bearing: null`; direction would have to be derived from consecutive positions (future goal 4).
  - Every vehicle has trip_id, route_id, vehicle id, label (same as id), timestamp, current_stop_sequence and stop_id. All 708 trip_ids are in the static `trips.json`, and route_ids match.
  - 603 of 708 vehicles have a matching trip update; every one of those has a stop update at or after its current stop sequence.
  - Position age: median 25 s, max ~10 min. The UI should show staleness per vehicle.
  - 161 vehicles are at stop sequence 1 (waiting at the first stop), and they tend to show as early.
  - Delay among moving vehicles: p10 −166 s, median +22 s, p90 +234 s.
  - 8 trips are CANCELED (all their stops SKIPPED); 306 stop updates are SKIPPED with no arrival/departure.
  - One trip_id had two trip updates for two different vehicles, hence matching on vehicle id too (see Delay selection).
- Fixtures are a snapshot of live data (vehicle ids and positions). They're committed for tests; refresh with `npm run feed:sample`.
