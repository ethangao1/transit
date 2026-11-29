# Live Transit Map: Plan and Specification

This is the project's living spec. Update it as decisions are made or findings come in. The multi-agency work (requirements with the user's answers, design and Tasks 1–8) is in [`multi-agency.md`](multi-agency.md).

## Problem Statement

A Next.js app that shows every route of several transit agencies on one map (today TransLink in Metro Vancouver and the TTC in Toronto), plus live vehicle positions. Each vehicle shows its route, destination (headsign), vehicle id and delay. Route shapes and timetables come from each agency's static GTFS in `gtfs-static/<agency>/`. Live data comes from each agency's GTFS-realtime feeds. Adding an agency means writing a config file and adding a data folder, not changing code.

## Requirements

- **Cities.** Every agency is on one map. Each city can be turned on or off (saved in `localStorage`; all on by default; the map opens on the first agency, Vancouver). A city that is off fetches nothing, polls nothing, runs no schedule tick, and has no sources or layers on the map. Each city has a "Go" button.
- **Modes.** Generic modes `bus | metro | tram | rail | ferry | other` from GTFS route_type (0 tram, 1 metro, 2 rail, 3 bus, 4 ferry; extended 100s rail, 400s metro, 700s bus, 900s tram, 1000s ferry). Each city has its own mode toggles with the agency's labels (Vancouver: Bus, SkyTrain, West Coast Express, SeaBus; Toronto: Bus, Subway, Streetcar / LRT).
- **Exclusions.** Per agency (`excludedRouteTypes`). TransLink drops HandyDART (route_type 715, on-demand) from the whole project.
- **Live vehicles.** Clicking one opens a popup with route/headsign, vehicle, delay and how long ago the position was reported. Buses are circles coloured by delay; realtime vehicles of other modes are rotated rectangles filled with the delay colour.
- **Delay.** From the trip-updates feed, matched by trip_id (and vehicle id). Stop-level `delay` when sent; otherwise predicted `time` minus the scheduled time from the static `stop_times.txt` (see Delay selection).
- **Scheduled vehicles.** Modes with no realtime data (`scheduledModes`: TransLink SkyTrain, WCE, SeaBus; TTC subway) are shown at their scheduled positions, moving smoothly, as rectangles rotated along the track in the route colour. The popup shows line, headsign, "Scheduled (no live data)" and the next stop.
- **Build.** `npm run gtfs:build [-- <agencyId>]` turns each agency's static GTFS into compact files. It stays in the repo so it can be rerun when an agency publishes new data.
- **Serving.** For now, clients poll `GET /api/agencies/<id>/vehicles` every ~15 s. API keys stay on the server. A separate push server will replace polling later, so fetch-and-merge logic must be plain, framework-independent modules.
- **Basemap:** OpenFreeMap (`https://tiles.openfreemap.org/styles/liberty`, no key).
- **Tests:** Vitest unit tests only. No Playwright for now.
- **Secrets.** API key values are never printed, logged or committed. Agency configs hold env var names only. `.env*` is gitignored.
- **Legal: data notices.** The footer shows every agency's notice, whether or not the city is on.
  - **TransLink** requires this exact text to be *prominently displayed*:
    > Route and arrival data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.
    - Use it exactly as given. It lives only in `TRANSLINK_NOTICE` in `lib/attribution.ts`; don't retype it elsewhere.
    - It is rendered in the root layout, so every page shows it.
    - It must be readable and visible without interaction: never in a collapsed menu, tooltip or MapLibre's collapsible attribution control, and never covered by the map, panels or popups. Normal size, WCAG AA contrast.
  - **TTC**: "Contains information licensed under the Open Government Licence – Toronto." (the licence's default statement), linked to https://open.toronto.ca/open-data-licence/ (`TTC_NOTICE`, `TTC_LICENCE_URL`).
  - The basemap attribution (OpenFreeMap / © OpenStreetMap contributors) stays visible as well.

## Future Goals (not in scope now, but don't block them)

1. Bus stops with their live upcoming arrivals.
2. Routes coloured by actual current frequency.
3. The actual route (shape) each vehicle is following.
4. Interpolated and extrapolated vehicle positions, possibly using averages from past data.
5. A "Time Machine" to view schedules and vehicle positions at a different time.
6. Every vehicle's popup (buses included) shows its next few stops with times. Scheduled vehicles show one next stop today; the next-stop code is kept separate so it can be extended to several stops and to buses.
7. More transit agencies, possibly in many more cities (see the README for the steps).
8. Clicking a vehicle highlights its route (uses the existing `<id>-routes-selected` layer; ideally the vehicle's own shape, see goal 3).
9. Calculate where along its route each vehicle is (distance along the shape), for possible data analysis. `lib/geo/alongShape.ts` is the starting point: it already maps distance → position; the reverse (position → distance, by projecting onto the shape) is the missing piece.
10. Research a way to show smooth movement for realtime vehicles such as buses (e.g. animate between reported positions along the shape, or extrapolate from schedule and delay). Reuse `pointAtDistance` from the scheduled-vehicle work.
11. Schedules for all modes in the browser (not only `scheduledModes`), for goals 1, 5 and 6. The server already has every realtime trip's stop times (`data/gtfs/<id>/stoptimes.json`); a browser version will likely need splitting or loading per route.
12. **Service alerts.** Each agency's config already records its alerts URL where known (TTC: `https://gtfsrt.ttc.ca/alerts/all?format=binary`, the combined feed; TransLink: to be confirmed with the user, don't guess).
13. **Notices in a collapsed area.** The footer notices may move to a collapsed area later. TransLink's notice must stay visible even then, because its terms forbid hiding it in a collapsed menu.
14. **Scheduled stop times from the source for every stop (requested 21 Nov 2026, not implemented).** Convert SkyTrain and every route whose schedule is stored as a start time plus offsets so that each stop's time comes from the actual source (`stop_times.txt`), with no offsets.
    - Check before starting: `public/gtfs/<id>/schedule.json` already stores `arr` (and `dep` when different) for every stop, copied from `stop_times.txt` as seconds since service-day start; no route uses offsets today. Offsets would only appear for `frequencies.txt` trips, which the build doesn't support yet. Confirm the intended scope with the user first.

Design choices that keep these possible without building them now:

- `lib/agencies/*`, `lib/gtfs/*`, `lib/realtime/*` and `lib/schedule/*` must not import from `next`. They are plain TypeScript the future push server can import directly. Next-specific code (route handler, `'use cache'`) lives only in `app/`.
- Shared code handles everything the GTFS and GTFS-realtime specs allow (optional files and fields, `delay` or `time`); agency configs carry each agency's choices. Add an agency-specific option only for a feed that breaks the spec, and never branch on an agency id.
- `trips.json` includes `shapeId` and `serviceId`. Goal 3 needs `shapeId`; goal 5 needs `serviceId` together with the calendars.
- Vehicle records carry `tripId`, `shapeId`, `timestamp` and `bearing` (goals 3 and 4).
- Route GeoJSON features use `routeId` as the feature `id` (one source per agency), so goal 2 can colour routes with MapLibre feature-state without rebuilding the file.
- The build is split into stages (routes, trips, shapes, schedule, stop times), so stages for stops (goal 1) can be added later.
- The merge step keeps trip updates indexed by trip_id in its own function (`indexTripUpdates`), so per-stop arrivals in goal 1 can reuse it.
- Not done now: saving realtime history (needed by goals 4 and 5). Designed when those goals start.

## Background

- Static GTFS files are CSVs. Some fields may be quoted, so `csv-parse` is used instead of splitting on commas. Optional files (`feed_info.txt`, `calendar.txt`, `calendar_dates.txt`) may be missing.
- TransLink (`gtfs-static/translink/`): most bus routes have an empty `route_color`; RapidBus, the 99 B-Line and SkyTrain have colours. Bus short names are zero-padded (`002`). SkyTrain routes have an empty short name and use the long name. Realtime has buses only, with stop-level `delay`.
- TTC (`gtfs-static/ttc/`, the **Merged GTFS** dataset): every route has a colour. Realtime (gtfsrt.ttc.ca) has buses and streetcars/LRT with bearings, but no subway positions, and sends only predicted `time`. The older "TTC Routes and Schedules" dataset uses different trip_ids from the feeds and must not be used.
- GTFS-realtime (https://gtfs.org/documentation/realtime/reference/): protobuf `FeedMessage`s, decoded with `gtfs-realtime-bindings`. 64-bit fields decode as `Long` objects; convert with `Number()`. A `StopTimeEvent` may carry `delay`, `time` or both; trip-level `delay` is experimental.
- Next 16.4 with `cacheComponents: true`: a GET route handler calls a helper marked `'use cache'` with a short `cacheLife`, so all clients share one upstream fetch per window. Arguments (the agency id) are part of the cache key. A synchronous `readFileSync` in a Server Component is a predictable value and runs during prerendering. File paths read at runtime must use literal segments (`path.join(process.cwd(), "data", "gtfs", id)`), or Next traces the whole project.
- Timezones: service-day maths uses `Intl` with the agency timezone and the GTFS "noon − 12 h" rule. `America/Toronto` observes DST; `America/Vancouver` is UTC−7 year-round since 8 Mar 2026 (tz 2026b).

## Architecture

```mermaid
flowchart LR
  subgraph Config["lib/agencies"]
    REG["index.ts: AGENCIES, getAgency"] --> TL["translink.ts"]
    REG --> TTC["ttc.ts"]
  end
  subgraph Offline["npm run gtfs:build [-- id] (rerun on new GTFS)"]
    GT["gtfs-static/&lt;id&gt;/*.txt"] --> S["scripts/build-gtfs.ts → buildGtfs(agency settings)"]
    S --> LK["data/gtfs/&lt;id&gt;/ routes, trips, stoptimes, meta"]
    S --> RG["public/gtfs/&lt;id&gt;/routes.geojson"]
    S --> SJ["public/gtfs/&lt;id&gt;/schedule.json"]
  end
  subgraph Server["Next.js server"]
    API["GET /api/agencies/[agency]/vehicles"] --> C["getVehicles(agencyId) 'use cache' ~15s"]
    C --> LV["loadVehicles(agency)"]
    LV --> F["fetchFeeds(agency.realtime)"]
    LV --> M["merge (delay from delay or time + stoptimes)"]
    LK --> M
  end
  subgraph Browser
    CP["CityPanel (localStorage)"] --> AL["AgencyLayer per enabled city"]
    AL -- "poll 15s" --> API
    AL -- "load once, tick ~150 ms" --> SJ
    AL --> ML["MapLibre: per-agency sources and layers, ordered by anchor layers"]
    ML --> RG
  end
```

### Directory structure

```
lib/
  agencies/                # per-agency config (framework-free, no secrets)
    types.ts               #   AgencyConfig, RealtimeConfig, agencyPaths(id)
    translink.ts, ttc.ts   #   one file per agency
    index.ts               #   AGENCIES registry, getAgency, findAgency, modeLabel
  attribution.ts           # TRANSLINK_NOTICE, TTC_NOTICE, TTC_LICENCE_URL
  gtfs/types.ts            # Mode, MODE_ORDER, RouteInfo, TripInfo, TripStopTimes, FeedMeta
  gtfs/lookups.ts          # agencyDataDir(id), getLookups(dir): load data/gtfs/<id>/*.json once
  realtime/                # fetchFeeds (URLs from config), merge, loadVehicles, summarize, format
  schedule/                # schedule.json types, service days, scheduled positions
  geo/alongShape.ts
scripts/
  build-gtfs.ts            # gtfs:build [-- id]
  fetch-feed-sample.ts     # feed:sample -- id
  schedule-now.ts          # schedule:now [-- id [time]]
  gtfs/                    # csv, routes, trips, shapes, schedule, stopTimes, build
app/
  api/agencies/[agency]/vehicles/  # route.ts + getVehicles.ts ('use cache')
  components/
    TransitMap.tsx         # map, anchors, click handler, city state
    AgencyLayer.tsx        # one agency's hooks, layers, filters, hit test
    agencyMapLayers.ts     # add/remove/mount an agency's sources and layers
    layerOrder.ts          # anchor-scheduled, anchor-realtime
    routeLayers.ts, vehicleLayers.ts, scheduledLayers.ts, scheduledIcon.ts  # layer factories
    CityPanel.tsx, cityPrefs.ts, StatusBadge.tsx, DataNotice.tsx, popupRows.ts
    useVehicles.ts, useScheduledVehicles.ts, pitchToggleControl.ts
gtfs-static/<id>/          # raw static GTFS, gitignored
data/gtfs/<id>/            # generated, committed, server-only
public/gtfs/<id>/          # generated, committed, served to the browser
tests/
  fixtures/gtfs/translink/ # tiny CSV fixtures
  fixtures/realtime/<id>/  # saved .pb samples
docs/PLAN.md, docs/multi-agency.md
```

### Agency config (`lib/agencies/<id>.ts`)

| Field | Meaning |
| --- | --- |
| `id` | URL-safe id; folder name under `gtfs-static/`, `data/gtfs/`, `public/gtfs/`, `tests/fixtures/realtime/` |
| `name`, `city` | Display names ("TTC", "Toronto") |
| `center`, `zoom` | Where "Go" flies to (`[lon, lat]`) |
| `staticDir`, `dataDir`, `publicDir`, `publicUrl` | From `...agencyPaths(id)` |
| `excludedRouteTypes` | route_type values dropped entirely (TransLink `[715]`) |
| `scheduledModes` | Modes with no realtime vehicles, shown from the schedule |
| `modeLabels` | Labels per mode; missing ones use `GENERIC_MODE_LABELS` |
| `notice` | `{ text, href? }` shown in the footer |
| `realtime` | `null`, or `{ positions, tripUpdates, alerts?, auth }` where `auth` is `{ type: "query", param, envVar }` or `{ type: "none" }` |

### Data formats

- `data/gtfs/<id>/routes.json`: `Record<routeId, { routeId, shortName, longName, mode, color, hasCustomColor, textColor }>`. `shortName` has leading zeros removed; empty → `longName`. Default colours when `route_color` is empty: bus `#4a90d9`, metro `#0033a0`, tram `#c8102e`, rail `#7b2d8e`, ferry `#00838f`, other `#666666`; text `#ffffff`.
- `data/gtfs/<id>/trips.json`: `Record<tripId, { routeId, headsign, directionId, shapeId, serviceId }>`.
- `data/gtfs/<id>/stoptimes.json`: `Record<tripId, { seq[], stops[], arr[], dep? }>` for every trip not in `scheduledModes`; seconds since service-day start, from `stop_times.txt` at every stop.
- `data/gtfs/<id>/meta.json`: `{ feedVersion, feedStartDate, feedEndDate, builtAt, modes, timezone }` (feed fields empty without `feed_info.txt`).
- `public/gtfs/<id>/routes.geojson`: one MultiLineString per route, feature `id` = routeId, properties `{ routeId, shortName, longName, mode, color, hasCustomColor }`, 5-decimal `[lon, lat]`, duplicate shapes removed.
- `public/gtfs/<id>/schedule.json`: see "Scheduled vehicles: design" below.
- Vehicle record: `{ id, label, lat, lon, bearing, tripId, routeId, routeShortName, mode, color, headsign, shapeId, directionId, delaySec, canceled, stopId, currentStopSequence, timestamp }`. API returns `{ generatedAt, feedTimestamp, vehicles }`. On the map, feature ids are `${agencyId}:${id}`.

### Delay selection

1. Find the trip update for the vehicle: match on trip_id **and** vehicle id when the update names a vehicle (one trip_id can have two updates for two vehicles); otherwise trip_id alone.
2. If the trip is CANCELED, delay is `null`.
3. Take the first StopTimeUpdate with `stop_sequence >= vehicle.current_stop_sequence` that gives a delay (SKIPPED stops have no arrival/departure):
   - its `arrival.delay`, then `departure.delay`;
   - else, when it has only a predicted `time`: that time minus the scheduled arrival (or departure) at the same stop in `stoptimes.json` (matched by `stop_sequence`, else `stop_id`). The service day is the trip's `start_date` when sent, otherwise whichever of the predicted local date ± 1 day puts the scheduled time closest to the prediction.
4. Otherwise use `TripUpdate.delay` (experimental; kept for spec compliance).
5. Otherwise `null`.

### Error handling

- Unknown agency, or one without realtime → 404.
- Missing API key → 500 naming the env var.
- Feed failure → 502, naming the agency. Error responses never contain the key or feed URL.
- Failed poll → browser keeps last vehicles, marked stale.
- Unknown trip_id → vehicle still shown, using realtime route_id plus whatever static route info exists.

## Task Breakdown (history)

The original single-agency tasks (1–15) are kept as a record; paths and names in them are from before the multi-agency change.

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

### Scheduled vehicles: design

Decisions (with the user):

- Modes: every mode with no realtime data, i.e. SkyTrain, WCE, SeaBus (`SCHEDULED_MODES` in `scripts/gtfs/schedule.ts`).
- Colour: the route's GTFS `route_color`, as for routes. No per-mode exceptions.
- Extraction: only trips of `SCHEDULED_MODES` for now. The format and build stage must allow an all-modes extraction later (future goal 11).
- Positions are computed in the browser, about 4–10 times per second (throttled, not every frame), paused when the tab is hidden.
- The "point at distance d along a shape" function is a framework-free `lib/` module, so buses can reuse it (future goal 10).
- Popup: line, headsign, "Scheduled (no live data)", next stop name and scheduled time. Trains only for now (future goal 6).

```mermaid
flowchart LR
  subgraph Build["npm run gtfs:build"]
    ST["stop_times.txt (streamed, scheduled-mode trips only)"] --> SB["scripts/gtfs/schedule.ts"]
    STOPS["stops.txt"] --> SB
    CAL["calendar.txt + calendar_dates.txt"] --> SB
    SH["shapes.txt (with dist)"] --> SB
    SB --> SJ["public/gtfs/schedule.json"]
  end
  subgraph Browser
    SJ --> H["useScheduledVehicles (tick ~150 ms)"]
    H --> L["lib/schedule: active services, trip position"]
    L --> G["lib/geo/alongShape: pointAtDistance → lon, lat, bearing"]
    H --> SRC["'scheduled-vehicles' source → rectangle symbol layer"]
  end
```

- `public/gtfs/schedule.json` (columnar): `timezone` (from `agency.txt`), `services` (`serviceId → { days, start, end, added[], removed[] }`), `routes` (scheduled routes only: name, mode, colour), `stops` (only stops those trips use: name, lat, lon), `shapes` (coordinates + cumulative km), `trips` (tripId, routeId, serviceId, headsign, shapeId, stop indexes, times in seconds since service-day start, distances in km).
- Service day: a service is active on a date if the date is in `added`, or its weekday matches within `start`–`end` and it isn't in `removed`. Each tick checks today's and yesterday's service day, so trips past midnight (`25:17:00`) work. Service-day start is local noon minus 12 h in the agency timezone (GTFS rule; correct across DST).
- Position: find the stop pair around now, interpolate distance linearly by time, `pointAtDistance(shape, d)` → `{ lon, lat, bearing }`. Active from first departure to last arrival. Vehicle id = tripId.
- Map: separate `scheduled-vehicles` source, a symbol layer with an SDF rectangle image (`icon-color` from route colour, `icon-rotate` from bearing, rotation aligned to the map), and a label layer at high zoom. Added below the bus layers so buses stay on top and clickable.

### Task 10: Build stage for the schedule file — DONE

- `npm run gtfs:build` also writes `public/gtfs/schedule.json` for trips of `SCHEDULED_MODES`.
- `scripts/gtfs/schedule.ts`: `parseGtfsTime` (`" 5:12:00"` → 18720, `"25:17:00"` → 91020), calendar parsing (only services those trips use), `collectStopTimes` (stream, keep wanted trips, sort by `stop_sequence` numerically), `buildSchedule`.
- `collectShapes` can also keep `shape_dist_traveled` (first point's distance kept when rounding drops a duplicate; haversine if missing). Empty first-stop distance = 0.
- Log trip and stop-time counts, missing distances, file size (raw and gzip). No size limit (removed by the user, 21 Nov 2026); a "pattern" format stays an option if size becomes a problem.
- Tests: fixtures for stop_times/stops/calendar/calendar_dates; time parsing; only scheduled modes kept; stop order with gaps; calendar exceptions; end-to-end build.

### Task 11: Service days and shape geometry in `lib/` — DONE

- `lib/schedule/serviceDays.ts`: local date in a timezone, service-day start (noon − 12 h via `Intl.DateTimeFormat`), `isServiceActive`.
- `lib/geo/alongShape.ts`: `pointAtDistance(coords, dists, d)` → lon, lat, segment bearing; clamps; binary search.
- Tests: weekday rules, added/removed dates, out-of-range dates, DST dates (8 Mar and 1 Nov 2026), clamping, mid-segment interpolation, north/east bearings.

### Task 12: Scheduled vehicle positions at a time — DONE

- `scheduledVehiclesAt(schedule, nowMs)` → `{ id, tripId, routeId, mode, color, label, headsign, lon, lat, bearing, nextStop }[]`. Trips indexed per service and sorted once per loaded schedule.
- `npm run schedule:now` prints active vehicles per line now.
- Tests: before/between/after stops, past-midnight trip via yesterday, inactive services excluded, next stop at exact departure, real `schedule.json` at a fixed weekday time (each SkyTrain line > 0 trains, inside GTFS bounds).

### Task 13: Trains on the map — DONE (not visually tested per AGENTS.md)

- `useScheduledVehicles` loads `/gtfs/schedule.json` once and ticks ~150 ms (paused when hidden), outside React state; `TransitMap` calls `setData` directly.
- `scheduledLayers.ts`: `scheduledToGeoJson`, SDF rectangle drawn in code, symbol + label layers. Mode filter reuses `vehicleFilterForModes`. If the schedule fails to load, buses still work.
- Tests: GeoJSON uses route colour and bearing; mode filter covers the scheduled layers. No visual testing.

### Task 14: Popup with next stop — DONE

- Click handler checks bus layer, then scheduled layer. Rows built by pure functions, rendered as text nodes. Scheduled time formatted in the agency timezone. Popup stays where clicked (doesn't follow the train).
- Tests: rows for a train, a train with no next stop, time formatting.

### Task 15: Docs — DONE

- Record format, findings (sizes, missing distances, DST), README `schedule:now`.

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
  - **Only buses** appear in the position feed (708 bus, 0 SkyTrain/SeaBus/WCE). SkyTrain, WCE and SeaBus vehicles are therefore shown from the schedule (Tasks 10–15).
  - **No `bearing` or `speed`** on any vehicle. Vehicle records keep `bearing: null`; direction would have to be derived from consecutive positions (future goal 4).
  - Every vehicle has trip_id, route_id, vehicle id, label (same as id), timestamp, current_stop_sequence and stop_id. All 708 trip_ids are in the static `trips.json`, and route_ids match.
  - 603 of 708 vehicles have a matching trip update; every one of those has a stop update at or after its current stop sequence.
  - Position age: median 25 s, max ~10 min. The UI should show staleness per vehicle.
  - 161 vehicles are at stop sequence 1 (waiting at the first stop), and they tend to show as early.
  - Delay among moving vehicles: p10 −166 s, median +22 s, p90 +234 s.
  - 8 trips are CANCELED (all their stops SKIPPED); 306 stop updates are SKIPPED with no arrival/departure.
  - One trip_id had two trip updates for two different vehicles, hence matching on vehicle id too (see Delay selection).
- Fixtures are a snapshot of live data (vehicle ids and positions). They're committed for tests; refresh with `npm run feed:sample`.

### Scheduled vehicles (Tasks 10–15)

- Files:
  - Build: `scripts/gtfs/schedule.ts` (`SCHEDULED_MODES`, `parseGtfsTime`, `parseCalendars`, `collectStopTimes`, `measuredShape`, `parseStops`, `buildSchedule`). `shapes.ts` now has `collectShapePoints` + `pointsToLine`, so `shapes.txt` is streamed once for both routes.geojson and the schedule.
  - Shared, framework-free: `lib/geo/alongShape.ts` (`pointAtDistance`, `distanceAlongShape`, `haversineKm`, `bearingDeg`), `lib/schedule/{types,serviceDays,positions,format}.ts`.
  - UI: `app/components/{scheduledLayers.ts,useScheduledVehicles.ts,popupRows.ts}`; `TransitMap.tsx` wires them in.
  - `npm run schedule:now [-- <ISO time or epoch ms>]` prints running vehicles per line.
- `vitest.config.mts` now has the `@/` alias, so tests can import app modules that use it at runtime.
- **Size (feed 26SEP_20261113):** 5,843 trips (Expo 2,409, Canada 1,686, Millennium 1,292, SeaBus 434, WCE 22), 90,547 stop times, 138 stops, 10 services. `schedule.json` is 2.59 MB raw / 210 KB gzipped, under the 300 KB target, so no "pattern" format is needed. Whole build ~4.6 s, peak ~370 MB.
- **Distances:** every scheduled shape point and stop time has `shape_dist_traveled` (km), except the first stop (empty = 0). No projection or computed distances were needed (0 trips projected, 0 shapes computed); the fallbacks exist for other feeds.
- **Times:** none missing. SkyTrain arrival = departure (minute resolution), so trains don't dwell. WCE and SeaBus are also arrival = departure, so `dep` is omitted throughout today's file.
- **Stops:** stop names come from the parent station (e.g. "Edmonds Station" rather than "Edmonds Station @ Platform 2"); positions are the platform's.
- **Calendars:** most scheduled services exist only in `calendar_dates.txt` (e.g. WCE `92402`, `155601`); handled by `added`/`removed`.
- **Timezone:** British Columbia moved to permanent UTC−7 on 8 Mar 2026 (IANA tz 2026b; Node 24.22.3 ships tz 2026e), so `America/Vancouver` no longer falls back in November. Service-day maths uses `Intl` with the agency timezone and the GTFS "noon − 12 h" rule; DST behaviour is tested with `America/Los_Angeles`. Browsers or servers with tz data older than 2026b would compute Vancouver times one hour off between November and March.
- **Spot checks with `schedule:now`** (Wed 25 Nov 2026): 09:00 → 86 vehicles (Expo 41, Millennium 24, Canada 18, SeaBus 3); 12:30 → 54 (no SeaBus: midday sailings leave each side every 15 min and take 12 min, so 12:30 falls between the 12:16/12:17 sailings, which arrive at 12:28/12:29, and the 12:31/12:32 ones); 01:45 Fri → 7. WCE runs only in the weekday peaks (last morning arrival 08:40).
- Map: scheduled vehicles use their own source and two symbol layers below the bus layers. The icon is an SDF rounded rectangle drawn in code (alpha 192 = edge, 32 per px, 2× pixel ratio, 12 px padding for the 3 px halo), filled with `icon-color` from the route colour and rotated with `icon-rotate` = bearing, `icon-rotation-alignment: map`. The mode toggles filter them with `vehicleFilterForModes`. Positions tick every 150 ms while the tab is visible, without React state.
- Popup: "Route" (headsign, which already includes the line name), "Scheduled (no live data)", "Next stop: <station>" (no time) or "End of line". The popup stays where the train was clicked.

### Expanding to more transit systems (multi-agency Tasks 1–8)

TTC:
- https://bustime.ttc.ca/gtfsrt/vehicles, https://bustime.ttc.ca/gtfsrt/trips, https://bustime.ttc.ca/gtfsrt/alerts in the same GTFS form
- Static: in google_transit -> TTC routes and schedules
- If subways have no realtime, display them the same way as vancouver skytrain. If they do, display them like buses but with the square train-like icon.
- Restructure the current google_transit folder to be something with a better name, and organized by transit agency.
- The project should be set up so new transit systems/data can be added with little change in code.

Detailed plan (requirements with the user's answers, design, Tasks 1–8): [`multi-agency.md`](multi-agency.md).

#### Multi-agency Tasks 1–3 — DONE

- **Folders:** raw GTFS is in `gtfs-static/translink/` and `gtfs-static/ttc/` (`/gtfs-static/` gitignored). Outputs moved with `git mv` to `data/gtfs/translink/` and `public/gtfs/translink/`; fixtures to `tests/fixtures/gtfs/translink/` and `tests/fixtures/realtime/translink/`.
- **Config:** `lib/agencies/{types,translink,index}.ts`. `index.ts` has `AGENCIES`, `getAgency(id)` (throws `UnknownAgencyError`), `findAgency(id)`, `GENERIC_MODE_LABELS` and `modeLabel(agency, mode)`. `agencyPaths(id)` derives `staticDir`, `dataDir`, `publicDir` and `publicUrl`. TransLink has no `alerts` URL yet: it must be confirmed with the user.
- **Build:** `buildGtfs` takes `excludedRouteTypes` and `scheduledModes`; `parseRoutes(csv, excluded)` and `scheduledTripIds(routes, trips, modes)` take them as arguments. `feed_info.txt` is optional (warning, empty fields). `meta.json` has `modes` (in `MODE_ORDER`, now in `lib/gtfs/types.ts`). `npm run gtfs:build [-- <id>]`.
- **Modes:** `bus | metro | tram | rail | ferry | other`; `routeTypeToMode` handles extended types by hundred. Tram default colour `#c8102e`. The route tier `skytrainFerry` is now `metroFerry` (`routes-metro-ferry`) and also matches tram. The rebuilt TransLink data only changed `skytrain` → `metro`.
- **Page:** `app/page.tsx` reads `data/gtfs/<id>/meta.json` with `readFileSync` (a predictable value under `cacheComponents`, so it's done in the prerender; `/` stays static). Still one agency on the map (`AGENCIES[0]`) until Task 5.
- **Realtime:** `fetchFeeds(realtime, { agencyName, env, fetchImpl, timeoutMs })` and `feedUrl(realtime, feed, env)` build URLs from `auth` (`query` → `?<param>=<env value>`, `none` → as is). Errors name the agency and env var, never the key or URL. `loadVehicles(agency)` returns `not_found` (404) for an agency without realtime.
- **API:** `GET /api/agencies/[agency]/vehicles`; `getVehicles(agencyId)` is the `'use cache'` helper, so the id is part of the cache key. Unknown ids get 404 before anything is loaded. `/api/vehicles` is gone. `useVehicles(agencyId)` polls the new URL.
- **File tracing:** `next build` warned that `path.resolve(process.cwd(), dataDir)` traced the whole project. Paths are now built with literal segments (`agencyDataDir(id)` = `path.join(process.cwd(), "data", "gtfs", id)` in `lib/gtfs/lookups.ts`, and the same in `page.tsx`); the warning is gone.
- **Scripts:** `schedule:now [-- <id> [<time>]]`; `feed:sample -- <id>` writes `tests/fixtures/realtime/<id>/` and uses `--env-file-if-exists`, so agencies without a key don't need `.env`.
- **Checks:** 164 tests pass, `next build` passes, `curl /api/agencies/translink/vehicles` → 200 with 856 vehicles, `/api/agencies/nope/vehicles` → 404, `/api/vehicles` → 404.

#### Multi-agency Task 4 — DONE (stopped once for the findings below, then resolved with the user)

- Added `lib/agencies/ttc.ts` (centre -79.38, 43.70, zoom 11; three bustime.ttc.ca URLs, `auth: none`; labels Bus / Subway / Streetcar / LRT) and `TTC_NOTICE` + `TTC_LICENCE_URL` in `lib/attribution.ts`. Registered after TransLink.
- **Static build (`gtfs:build -- ttc`)**, no `feed_info.txt` (warning, empty meta): 237 routes, route_type 3 → 214 bus, 0 → 20 tram, 1 → 3 metro. 104,164 trips. 1,563 shapes (215 duplicates merged), 230 route features; no shape for 124, 200–203, 303, 508. Calendar 1 Nov – 21 Dec 2026. 7.5 s, peak ~470 MB.
  - `data/gtfs/ttc/trips.json` 14.47 MB, `routes.json` 32.6 KB; `public/gtfs/ttc/routes.geojson` 7.20 MB (742.5 KB gzip).
  - `schedule.json` with `scheduledModes: ["metro"]`: 4,750 trips, 121,298 stop times, 148 stops, 4.46 MB / 400.1 KB gzip (the size limit has since been removed).
- **Feed sample (`feed:sample -- ttc`)**: 1,545 vehicles; all have position, bearing (289 distinct values) and speed. 1,220 have a trip_id and route_id; 325 have no trip.
  - By mode (via route_id): bus 1,019, tram (streetcar/LRT) 201, metro 0. So `scheduledModes` = `["metro"]`.
  - Trip updates: 1,900 updates, 27,797 stop time updates, **0 with `delay`**: only absolute `time` (26,486 arrival, 784 departure).
  - **trip_ids don't match the static data**: 4 of 1,220 vehicle trip_ids (and 5 of 1,900 trip updates) exist in `trips.json`, and those 4 belong to other routes (coincidences). Static ids are 50,941,415–51,054,315; realtime ids range from -1,872,228,946 to 101,951,070, so they look like a separate id space.
- All three stop conditions in the plan were hit; Tasks 4 (rest) – 8 wait for a decision. The user has since removed the size limit, so only delays (`time` only) remain open.

**Trip_id mismatch resolved (21 Nov 2026).** The static data above came from the "TTC Routes and Schedules" dataset, whose trip_ids are a different id space. The "Merged GTFS" dataset (`completegtfs.zip`, feed `S1000544`, 1 Nov – 19 Dec 2026) matches: 1,216 of 1,220 vehicle trip_ids and 1,896 of 1,900 trip updates, all on the same route. Both bustime.ttc.ca and gtfsrt.ttc.ca serve the same data. Per the user: `gtfs-static/ttc/` is now the merged GTFS, and `ttc.ts` uses the gtfsrt.ttc.ca endpoints (`/vehicles/position`, `/trips/update`, combined `/alerts/all`, all `?format=binary`), with bustime.ttc.ca as the documented fallback (see `multi-agency.md`, Requirements). gtfsrt.ttc.ca's release notes (3.0.0) say vehicle positions cover surface routes only, confirming `scheduledModes: ["metro"]`.

- **Rebuild on the merged GTFS:** 230 routes (209 bus, 18 tram, 3 metro; the 7 routes without shapes are gone), 104,068 trips, 1,556 shapes (157 duplicates merged), 230 route features. `feed_info.txt` is present. `trips.json` 14.66 MB. `schedule.json` 4.45 MB / 399.7 KB gzip. **`routes.geojson` grew to 18.67 MB / 3.48 MB gzip** (was 7.20 MB / 742 KB): the merged `shapes.txt` is 46 MB against 18 MB, i.e. denser shape points.
- **New sample (gtfsrt.ttc.ca):** 1,540 vehicles, 1,127 with a matching trip update; still no `delay`, only `time` (26,302 arrival times).
- **`schedule:now -- ttc`:** Thu 19 Nov 2026 08:30 → 108 trains (Line 1: 62, Line 2: 44, Line 4: 2; Line 4 runs every ~5.5 min with 8.4-min trips and no terminal dwell, so 2–3 trains at a time); Sun 22 Nov 10:00 → 54.
- **Tests added:** TTC config and fixtures (`tests/realtime/ttc.test.ts`: decode, bearings, `time` without `delay`, >95 % trip_id match, bus + tram in the feed, no metro), real TTC routes include metro and tram, `TTC_NOTICE` text, TTC schedule has trains on Lines 1, 2 and 4 inside Toronto.
- Task 4 is DONE apart from delays, which are Task 4b.

#### Multi-agency Task 4b — DONE

- **Build:** one pass over `stop_times.txt` now feeds both `schedule.json` (`scheduledModes` trips) and a new server-only `data/gtfs/<id>/stoptimes.json` with every other trip's scheduled times at every stop: `{ seq[], stops[], arr[], dep? }`, seconds since service-day start, copied from the source (no offsets). `meta.json` gains `timezone` (from `agency.txt`). Code: `scripts/gtfs/stopTimes.ts`.
- **Sizes:** TransLink 57,239 trips, 29.4 MB; TTC 99,318 trips, 52.6 MB (17.1 MB gzip). Both loaded in one Node process: ~191 MB heap, ~424 MB RSS. Full `gtfs:build` (both agencies): 16.4 s, peak ~1.66 GB RSS. Both files are committed like the other outputs; the TTC one is over GitHub's 50 MB warning size (no remote is set up yet).
- **Merge:** `selectDelay(update, seq, schedule?)` takes the first stop update at/after the vehicle's stop that has a `delay`, or else a predicted `time` that can be matched to the timetable (by `stop_sequence`, else `stop_id`). `delayFromTime` uses the trip's `start_date` when the feed gives one, otherwise the service day (predicted local date ± 1) that puts the scheduled time closest to the prediction. Generic GTFS-realtime handling; agencies that send `delay` (TransLink) behave as before.
- **Fixture results:** TTC 1,112 of 1,540 vehicles get a delay (median +58 s, 5th–95th percentile −352 s to +975 s). TransLink 603 of 708 (median +7 s), as before.

#### Multi-agency Task 5 — DONE (not visually tested per AGENTS.md)

- Layer modules are factories: `routeLayerIds/routeLayers/routeTierFilters/routesSourceId(agencyId)`, `vehicleIds/vehicleLayers(agencyId)`, `scheduledIds/scheduledLayers(agencyId)`; ids look like `translink-routes-bus`, `ttc-vehicles-dots`, `ttc-scheduled-icons`. `SCHEDULED_ICON_ID` is shared and added once.
- Vehicle and scheduled GeoJSON features (id and `properties.id`) are `${agencyId}:${id}` (`mapFeatureId`). Route features keep raw route ids: each agency has its own routes source, so they can't collide.
- `layerOrder.ts`: two hidden background layers, `anchor-scheduled` and `anchor-realtime`, are added on top at load. `agencyMapLayers.ts` (`addAgencyLayers` / `removeAgencyLayers`, on a minimal `LayerHost` interface) inserts routes before the basemap's first label layer (computed once, before our layers exist), scheduled layers before `anchor-scheduled`, realtime before `anchor-realtime`.
- `AgencyLayer.tsx` (renders nothing) owns one agency's `useVehicles` / `useScheduledVehicles` (each skipped when the agency has no realtime or no scheduled modes), its layers, mode filters, hover cursor and a hit test. `TransitMap` keeps one click handler and asks each agency's hit test in registry order (realtime, then scheduled, per agency).
- `StatusBadge` shows one line per city; `ModePanel` is one fieldset per city (replaced by `CityPanel` in Task 6). `DataNotice` renders every agency's notice from the registry; TTC's links to the licence (`text-sky-300` on `zinc-900`, ~11:1 contrast). Title and map `aria-label`: "Live Transit Map".
- Tests: unique ids per agency, namespaced GeoJSON ids, layer order with a fake map for both add orders, removal leaves the other agency intact, `DataNotice` markup.

#### Multi-agency Task 6 — DONE (not visually tested per AGENTS.md)

- `CityPanel.tsx` replaces `ModePanel`: per city a checkbox ("Vancouver (TransLink)"), a "Go" button (`flyTo` the city's centre and zoom) and, when on, that agency's mode checkboxes with its labels. It scrolls (`max-h`) instead of growing over the status badge; the footer notices are outside the map area, so it can't cover them.
- `cityPrefs.ts`: `localStorage["transit-map:cities"]` = `{ version: 1, disabled: [ids] }`. Storing the *disabled* cities means agencies added later start on. Bad JSON, wrong shapes and unknown ids fall back to "on"; blocked storage is ignored.
- `TransitMap` keeps `enabled = null` until storage is read after mount, and renders `AgencyLayer` only for enabled cities, so a city turned off never fetches on load and there's no hydration mismatch. Turning a city off unmounts its `AgencyLayer`: polling and the schedule tick stop, and `mountAgencyLayers`' cleanup removes its hover listeners, layers and sources. The open popup is closed too.
- `shownModes(modes, visible)` gives each agency's own filter (null = no filter).
- Tests: stored-state parsing (bad JSON, unknown ids, later agencies), per-agency filters, cleanup with a mocked map (including a map that was already removed).

#### Multi-agency Task 7 — DONE (not visually tested per AGENTS.md)

- Realtime layers per agency, bottom to top: `<id>-vehicles-icons` (symbol; modes other than bus and unknown: the shared rectangle from `scheduledIcon.ts`, `icon-color` = delay colour, `icon-rotate` = `coalesce(bearing, 0)`, black halo like the circles' stroke), `<id>-vehicles-dots` (circle; bus and unknown-route vehicles), `<id>-vehicles-labels`.
- `vehiclesToGeoJson` adds `bearing` (null when the feed has none; the icon then points north). TTC sends bearing for every vehicle; TransLink sends none, but its feed has no trains anyway.
- Each realtime layer has a base filter; `withModeFilter(base, modeFilter)` combines it with the city's mode filter (`vehicleLayerFilters`). The click hit test and the hover cursor include the icons layer.
- On the map today: TTC streetcars and LRT (Lines 5 and 6 when running, tram mode) are rectangles coloured by delay; buses in both cities stay circles; subway, SkyTrain, WCE and SeaBus stay scheduled rectangles in route colours.

#### Multi-agency Task 8 — DONE

- `docs/PLAN.md`: the sections above "Task Breakdown (history)" now describe the multi-agency app (requirements, future goals 12–14, background, architecture, directory structure, agency config format, data formats, delay selection, error handling). The single-agency task log and findings are kept as history.
- README: per-agency commands, both notices, updating each agency's GTFS, and step-by-step "Adding an agency".

### STM (Montréal) and 60 s polling (29 Nov 2026)

**Asked:** add the STM, as transit-data did (its docs/FINDINGS.md, "STM (Montréal): feasibility"). User's answers:
- **Key:** the same `STM_API_KEY` as the transit-data collector. The limit (10,000 requests/day per account) is shared, but the map isn't left on all day, so requests aren't counted.
- **Polling:** every 60 s for all agencies. The client polls every 60 s, and the server cache (`cacheLife`) is 60 s, `expire` 120 s. `STALE_AFTER_MS` goes from 45 s to 180 s (a healthy response can be about 120 s old).
- **Metro:** shown at scheduled positions, like the TTC subway and SkyTrain. The realtime feed has buses only.
- **Static GTFS:** unzipped once from the collector's archived copy (version `2026-11-29_9f9b8bb89143`, feed `20261029135439_26N`, 24 Aug 2026 – 3 Jan 2027).

**Changes:**
- `RealtimeAuth` has a new `{ type: "header"; header; envVar }` option. `feedRequest()` returns the URL and headers, and the key goes only in the header. Tests check that the URL and error messages never contain the key.
- `lib/agencies/stm.ts`: Montréal, `[-73.6, 45.52]`, zoom 11, `scheduledModes: ["metro"]`, labels Bus / Métro, v2 feeds with the `apikey` header. `STM_NOTICE` (CC BY 4.0) is in `lib/attribution.ts`, linked to the licence.

**Findings:**
- **Build:** 210 routes (206 bus, 4 metro), 238,895 trips, 537 shapes. No `shape_dist_traveled`, so stop distances are projected (the build already handles that). Metro schedule: 15,502 trips, 72 stops. Took 15 s.
- **Output sizes:** `routes.geojson` 2.4 MB, `schedule.json` 6.5 MB, `trips.json` 26.8 MB, **`stoptimes.json` 146 MB**, which is over GitHub's 100 MB file limit. (Dropping services that ended before the build date would only get it to about 97 MB.) **Fix (user's choice): the build writes `stoptimes.json.gz` for every agency, and `getLookups` gunzips it.** STM 26.7 MB, TTC 17.0 MB (was 55 MB), TransLink 5.4 MB (was 31 MB). TransLink's and TTC's existing files were gzipped as they were rather than rebuilt, so their `builtAt` is unchanged.
- **Feed sample** (Sun 29 Nov 2026, 13:51 local): 517 vehicles, all with position, bearing, speed, trip_id and stop_id. Trip updates: 1,323 trips, 40,235 stop time updates, absolute times only (no `delay`), so delays come from `stoptimes.json`.
- **Merge:** 517 of 517 trip_ids are in the static data (all get headsigns); 452 get a delay (median +49 s, 5th–95th percentile −67 s to +468 s). All realtime vehicles are buses.
- `schedule:now -- stm` at 13:52 Sunday: 28 metro trains (Line 1: 10, Line 2: 13, Line 4: 2, Line 5: 3).
- **Production check** (`next build` + `next start`, one request per agency): STM 513 vehicles (444 with delay, all with headsigns), TTC 1,311, TransLink 672. The STM response doesn't contain the key.
- **Popup route names (follow-up):** STM's `trip_headsign` is only a direction for buses ("Ouest", "Nord") and the terminus for the métro ("Station Angrignon"), so popups didn't name the route. New config option `prefixRouteToHeadsign` (STM only): the build writes "<route> – <headsign>", where the route is the long name if it already contains the number ("Ligne 1 - Verte – Station Angrignon"), otherwise number and name ("24 Sherbrooke – Ouest"). This covers realtime and scheduled popups. STM `trips.json` 26.8 → 31.7 MB.
- **Console warnings `Image "…" could not be loaded` (follow-up):** from the OpenFreeMap liberty basemap, not our layers. Its POI layers use the OpenMapTiles class as the icon name, and its sprite (264 images) has none for 16 classes: atm, books, brewery, hardware, ferry_terminal, jewelry, kindergarten, mobile_phone, motorcycle, office, optician, shoes, sports, stationery, toys, garden_centre. `TransitMap` now answers `styleimagemissing` with a transparent 1×1 image (`missingImages.ts`); those POIs keep their labels. Our own `SCHEDULED_ICON_ID` is never replaced.
