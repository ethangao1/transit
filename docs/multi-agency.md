# Multi-agency map (TransLink + TTC): plan

Status: Tasks 1–4 done; Tasks 4b–8 not started. Tasks 1–8 below run in order. Findings go into `docs/PLAN.md` as each task finishes.

## Problem statement

The app only works for TransLink. Feed URLs, the API key, data paths, attribution, map centre, mode names and scheduled modes are all hard-coded. The goal is to add the TTC (Toronto) on the same map, with per-city on/off toggles, so that adding another agency later means writing a config file and adding a data folder, not changing code.

## Requirements

These include the user's answers to the planning questions.

- **One map with every city** (answer 1 = b). Each city can be turned on or off. A city that is off doesn't fetch its routes or schedule, doesn't poll its realtime feed, and doesn't run its schedule tick. Its sources and layers are removed from the map.
- **Start state.** Every city starts on, and the map opens on Vancouver. Each city has a "jump to" button. The on/off choices are saved in `localStorage`.
- **Mode toggles** are nested under each city and use that agency's labels (for example, Vancouver: Bus, SkyTrain, West Coast Express, SeaBus; Toronto: Bus, Subway, Streetcar / LRT).
- **Generic modes** (answer 3 = a): `bus | metro | tram | rail | ferry | other`.
  - Basic route types: 0 → tram, 1 → metro, 2 → rail, 3 → bus, 4 → ferry.
  - Extended route types map the same way: 100s → rail, 400s → metro, 700s → bus, 900s → tram, 1000s → ferry.
- **Config and folder layout** (answer 2 = a):
  - Per-agency config lives in `lib/agencies/<id>.ts`, with a registry in `lib/agencies/index.ts`. It is framework-free (no `next` imports) and contains no secrets, only env var names.
  - Raw GTFS moves to `gtfs-static/<agency>/` and stays gitignored.
  - Build output goes to `data/gtfs/<agency>/` (server only) and `public/gtfs/<agency>/` (served to the browser).
- **Data notices.** For now the footer always shows every agency's notice, whether or not the city is on.
  - Later the notices may move to a collapsed area. TransLink's notice must stay visible even then, because its terms forbid hiding it in a collapsed menu.
  - `TRANSLINK_NOTICE` stays word for word and lives only in `lib/attribution.ts`.
  - The TTC notice, for now, is "Contains information licensed under the Open Government Licence – Toronto." with a link to https://open.toronto.ca/open-data-licence/. This is the licence's default statement for providers that don't specify their own.
- **TTC static GTFS:** the "Merged GTFS – TTC Routes and Schedules" dataset (https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/, `completegtfs.zip`), unzipped into `gtfs-static/ttc/`. The older "TTC Routes and Schedules" dataset uses different trip_ids from the realtime feeds, so it must not be used.
- **TTC realtime feeds** (no API key), from the documented service at https://gtfsrt.ttc.ca/:
  - `https://gtfsrt.ttc.ca/vehicles/position?format=binary`
  - `https://gtfsrt.ttc.ca/trips/update?format=binary`
  - alerts: the combined feed, `https://gtfsrt.ttc.ca/alerts/all?format=binary`
  - **Fallback:** the same feeds are served at `https://bustime.ttc.ca/gtfsrt/vehicles`, `.../trips` and `.../alerts` (same trip_ids, near-identical counts in a sample on 21 Nov 2026). Switch the URLs in `lib/agencies/ttc.ts` if gtfsrt.ttc.ca proves unreliable. Per-mode alert feeds (`/alerts/subway`, `/bus`, `/streetcar`, `/accessibility`, `/stops`) and `/trips/subway` (subway predictions, no positions) also exist.
- **Vehicle drawing.**
  - Realtime buses stay circles coloured by delay.
  - Realtime vehicles in other modes (metro, tram, rail, ferry) are drawn as the rotated rectangle, filled with their delay colour.
  - Modes with no realtime data are shown from the schedule, as Vancouver's SkyTrain is now.
  - For TTC, a saved feed sample decides which modes have realtime data.
- **Alerts are out of scope for now.** ("2=s" was read as "a".) Each agency's config records its alerts URL only. The TransLink alerts URL must be confirmed with the user, not guessed. Alerts become a future goal.

## Background

- **TTC `routes.txt`** has buses (route_type 3), subway Lines 1, 2 and 4 (type 1), and streetcars plus LRT Lines 5 and 6 (type 0).
- **TTC colours.** Every TTC route has a `route_color`, so all TTC buses land in the "custom colour" bus tier. That follows from the GTFS data and needs no special case.
- **No `feed_info.txt` for TTC.** The build currently requires it. It must become optional, with empty meta fields when missing.
- **Timezone.** TTC's is `America/Toronto`, which still observes DST. The service-day maths already uses `Intl` with the agency's timezone and the GTFS "noon minus 12 h" rule.
- **Single-agency assumptions in the current code:**
  - The lookups (`RoutesById`, `TripsById`) are flat maps keyed by raw GTFS ids. Route and trip ids collide across agencies (TTC route `"10"` vs TransLink ids), so lookups stay per agency.
  - Map feature ids must become `${agencyId}:${id}`.
  - `getVehicles()` takes no arguments, so the whole app shares one cache entry. `agencyId` must become an argument so it is part of the `'use cache'` key.
  - `tests/schedule/positions.test.ts` reads `public/gtfs/schedule.json`, which moves.
- **Where TransLink is hard-coded today:**
  - `lib/realtime/fetchFeeds.ts`: `FEED_URLS`, `TRANSLINK_API_KEY`, the `?apikey=` query parameter, error text.
  - `lib/realtime/loadVehicles.ts`: the missing-key error message.
  - `scripts/build-gtfs.ts`: default input and output paths.
  - `lib/gtfs/lookups.ts`: `DEFAULT_DATA_DIR`.
  - `app/page.tsx`: static import of `@/data/gtfs/routes.json`.
  - `app/components/routeLayers.ts`: `ROUTES_URL`, `MODE_LABELS`, `MODE_ORDER`.
  - `app/components/useScheduledVehicles.ts`: `SCHEDULE_URL`.
  - `app/components/useVehicles.ts`: `API_URL`.
  - `app/components/TransitMap.tsx`: `VANCOUVER` centre, zoom 10, `aria-label`.
  - `app/layout.tsx`: page metadata.
  - `scripts/gtfs/routes.ts`: `EXCLUDED_ROUTE_TYPES`, `DEFAULT_COLORS`, `routeTypeToMode`.
  - `scripts/gtfs/schedule.ts`: `SCHEDULED_MODES`.
  - `scripts/schedule-now.ts`: default schedule path.
  - `scripts/fetch-feed-sample.ts`: output paths.

## Proposed solution

```mermaid
flowchart LR
  subgraph Config["lib/agencies"]
    REG["index.ts: AGENCIES registry"] --> TL["translink.ts"]
    REG --> TTC["ttc.ts"]
  end
  subgraph Build["npm run gtfs:build [-- agencyId]"]
    IN["gtfs-static/&lt;id>/*.txt"] --> B["buildGtfs(agency config)"]
    B --> D["data/gtfs/&lt;id>/ routes, trips, meta(+modes)"]
    B --> P["public/gtfs/<id>/ routes.geojson, schedule.json"]
  end
  subgraph Server
    API["GET /api/agencies/[agency]/vehicles"] --> GV["getVehicles(agencyId) 'use cache'"]
    GV --> LV["loadVehicles(agency): fetchFeeds(agency.realtime) + merge(getLookups(dir))"]
  end
  subgraph Browser
    CP["CityPanel (localStorage)"] --> AL["AgencyLayer per enabled city"]
    AL --> UV["useVehicles(agency)"]
    AL --> US["useScheduledVehicles(agency)"]
    AL --> ML["add/remove per-agency sources + layers, ordered by anchor layers"]
  end
```

### `AgencyConfig`

- `id`, `name`, `city`, `center` (`[lon, lat]`), `zoom`
- `staticDir`, `dataDir`, `publicDir`: derived from `id`
- `excludedRouteTypes`: e.g. `[715]` for TransLink (HandyDART)
- `scheduledModes`: modes shown from the schedule because they have no realtime data
- `modeLabels`: labels for the modes this agency has, with generic fallbacks
- `notice: { text, href? }`
- `realtime`: `null`, or:
  - `positions`, `tripUpdates`, `alerts?`: feed URLs
  - `auth`: `{ type: "query", param, envVar }` or `{ type: "none" }`

### Map layer ordering

Two empty "anchor" layers, `anchor-scheduled` and `anchor-realtime`, are added once on map load. Each agency's scheduled and realtime vehicle layers are inserted before the matching anchor. This keeps scheduled vehicles below realtime ones, and both above routes, no matter which city is turned on first. Route layers keep using `routeLayerBeforeId()`.

## Task breakdown

### Task 1: Agency registry, data folders and a config-driven build (TransLink only)

- **Objective:** Move all of TransLink's data paths into config, and make the build and the app read them from there. The app should behave exactly as it does now.
- **Folders:**
  - Move the TransLink files from `google_transit/` to `gtfs-static/translink/`, and `google_transit/TTC Routes and Schedules Data/` to `gtfs-static/ttc/`.
  - In `.gitignore`, ignore `/gtfs-static/` instead of `/google_transit/`.
  - `git mv` the committed outputs into `data/gtfs/translink/` and `public/gtfs/translink/`.
- **Config:**
  - Add `lib/agencies/types.ts`, `lib/agencies/translink.ts` and `lib/agencies/index.ts`.
  - `translink.ts` holds `excludedRouteTypes: [715]` and the scheduled modes (metro, rail, ferry). Its notice uses the existing `TRANSLINK_NOTICE`.
  - Add `getAgency(id)`, which throws on an unknown id.
- **Build:**
  - `buildGtfs` takes the agency's `excludedRouteTypes`, `scheduledModes` and output dirs instead of module constants.
  - `feed_info.txt` becomes optional and logs a warning when missing.
  - `meta.json` gains `modes` (the modes present in the data).
  - `npm run gtfs:build [-- <agencyId>]` builds one agency, or every agency when no id is given.
- **App paths:**
  - `getLookups` defaults to the agency's data dir.
  - `ROUTES_URL` and `SCHEDULE_URL` become `/gtfs/<id>/...`.
  - `page.tsx` reads the modes from `meta.json`. First read the bundled Next docs (`node_modules/next/dist/docs/`) on file reads in Server Components under `cacheComponents`.
  - `schedule:now` takes an agency id.
- **Tests:**
  - The registry rejects unknown ids.
  - The build accepts injected excluded types and scheduled modes.
  - A missing `feed_info.txt` gives empty meta and no error.
  - The fixtures move to `tests/fixtures/gtfs/translink/`, and the real-schedule test uses the new path.
- **Demo:** `npm run gtfs:build -- translink` writes to the new folders, the map works as before, and all tests pass.

### Task 2: Generic modes with per-agency labels

- **Objective:** Rename `skytrain` to `metro`, add `tram`, and map the extended route types.
- **Guidance:**
  - Update `Mode`, `routeTypeToMode`, `DEFAULT_COLORS` (add a tram default) and the shapes `MODE_ORDER`.
  - Give route tiers generic names: `metroFerry` matches metro, tram and ferry.
  - Move `MODE_LABELS` from `routeLayers.ts` to `agency.modeLabels`, with generic fallbacks. TransLink's labels are "SkyTrain", "West Coast Express" and "SeaBus".
  - Rebuild the TransLink outputs.
- **Tests:** mode mapping for 0, 1 and 900; a label lookup with a fallback; tier filters; updated build expectations.
- **Demo:** The Vancouver map and panel look the same, and `routes.json` now says `metro`.

### Task 3: Config-driven realtime and a per-agency API

- **Objective:** Fetch any agency's feeds from its config, through `/api/agencies/[agency]/vehicles`.
- **Guidance:**
  - `fetchFeeds(realtime, options)` builds URLs from the auth config: a query parameter with the env var's value, or nothing.
  - `MissingApiKeyError` names the env var. Error messages name the agency, never the key or the URL.
  - `loadVehicles(agency)`. The `'use cache'` helper `getVehicles` takes `agencyId` as an argument, so each agency gets its own cache entry. First read the Next 16 docs on dynamic route params and `'use cache'` arguments.
  - The route returns 404 for an unknown agency, or one without realtime.
  - `feed:sample -- <agencyId>` writes to `tests/fixtures/realtime/<agencyId>/`.
  - `useVehicles(agencyId)` polls the new URL. Remove the old `/api/vehicles`.
- **Tests:**
  - URL building for both auth types, using a fake key.
  - Status mapping, including 404.
  - Each agency's id is passed to `getVehicles` separately.
  - The existing merge tests run on the moved fixtures.
- **Demo:** `curl /api/agencies/translink/vehicles` returns buses, `curl /api/agencies/nope/vehicles` returns 404, and the Vancouver map polls the new URL.

### Task 4: TTC config, static build and feed findings

- **Objective:** Add the TTC, then find out which of its modes have realtime data.
- **Guidance:**
  - Add `lib/agencies/ttc.ts` with:
    - centre (-79.38, 43.70), zoom 11
    - the three realtime URLs, with `auth: { type: "none" }`
    - labels "Bus", "Subway", "Streetcar / LRT"
    - the OGL-Toronto notice, with its text in a constant in `lib/attribution.ts`
  - Run `gtfs:build -- ttc` and record route_type counts, trip counts and file sizes.
  - Run `feed:sample -- ttc` and record:
    - vehicles per mode
    - whether bearing is present
    - whether delays come as `delay` or only as `time`
    - whether trip_ids match the static data
  - Set TTC's `scheduledModes` to the modes missing from the feed. Rebuild, and record the size of `schedule.json` (raw and gzipped). There is no size limit.
  - **Stop and report** if the feed sends only `time`, or if trip_ids don't match the static data.
- **Tests:**
  - TTC fixtures decode.
  - The real TTC routes include metro and tram modes.
  - The TTC notice constant matches the licence text.
  - `schedule:now -- ttc` shows trains at a fixed weekday time for any scheduled modes.
- **Demo:** `npm run gtfs:build` builds both agencies, `curl /api/agencies/ttc/vehicles` returns TTC vehicles, and the findings are in `docs/PLAN.md`.

### Task 4b: Delays from predicted times and the static timetable

- **Objective:** Give vehicles a delay when the feed sends only predicted `time` (TTC), using each trip's scheduled times from the static `stop_times.txt`.
- **Decided by the user:**
  - Use the timetable times from the static data; no new data source.
  - Store the actual scheduled arrival and departure at every stop of every trip. Do not compress to start times plus offsets: every trip has its own running times.
- **Guidance:**
  - The build writes a server-only stop-times file per agency in `data/gtfs/<id>/` (all realtime-mode trips, not only `scheduledModes`). Record its size and the server's memory use.
  - Delay selection stays as it is when the feed has `delay`. Otherwise: predicted `time` minus the scheduled time at the same stop (match by `stop_sequence`, else `stop_id`), on the trip's service day in the agency timezone (the existing `noon − 12 h` rule).
  - This is generic GTFS-realtime handling (a `StopTimeEvent` may carry `time`, `delay` or both), not a TTC special case.
- **Tests:** a delay from `time` only; `delay` still preferred when present; service days past midnight and across DST; unknown trip or stop → null; the TTC fixture gives delays for most matched vehicles.

### Task 5: Both cities on one map, with all notices shown

- **Objective:** Render every agency's routes, scheduled vehicles and realtime vehicles at the same time.
- **Guidance:**
  - Turn `routeLayers`, `vehicleLayers` and `scheduledLayers` into factory functions that take `agencyId` and produce source and layer ids such as `translink-routes-bus`.
  - Feature ids and properties carry `${agencyId}:${id}`.
  - Add the anchor layers on map load.
  - A non-visual `AgencyLayer` component (or hook) owns one agency's hooks and adds and removes its sources and layers.
  - Per agency, the click handler checks realtime layers first, then scheduled ones, using that agency's vehicle refs and timezone.
  - `DataNotice` renders each agency's notice from the registry. TTC's links to the licence. Contrast stays at WCAG AA or better.
  - Make the metadata title and the map `aria-label` generic ("Live Transit Map").
- **Tests:**
  - Factory ids are unique per agency.
  - GeoJSON ids are namespaced.
  - `DataNotice` content includes `TRANSLINK_NOTICE` exactly, and the TTC text.
  - Layer insertion order relative to the anchors is correct (as a pure function).
- **Demo:** Pan from Vancouver to Toronto and see routes and vehicles in both. Both notices show in the footer. No visual testing (see `AGENTS.md`).

### Task 6: City panel with on/off, nested mode toggles, jump-to and saved choices

- **Objective:** Let users turn cities and their modes on and off. A city that's off runs nothing.
- **Guidance:**
  - Replace `ModePanel` with `CityPanel`. Each city has a checkbox, a "Go" button (`flyTo` the city's centre and zoom), and nested mode checkboxes with its labels.
  - When a city is off, its `AgencyLayer` is unmounted. That stops polling and the schedule tick, and removes its layers and sources.
  - The enabled cities are saved to `localStorage`.
  - Agencies don't start until storage has been read after mount. This way a city the user turned off never fetches on load, and there are no hydration mismatches.
  - Mode filters are applied per agency.
  - The panel must not cover the footer notices.
- **Tests:**
  - Parsing stored state, including bad JSON, unknown ids, and agencies added later (which default to on).
  - Per-agency filters.
  - Turning a city off runs the cleanup that removes its sources and layers (with a mocked map).
- **Demo:** Turn Toronto off: its vehicles disappear and its requests stop. Reload, and it stays off. The "Go" buttons move between cities.

### Task 7: Rectangle icons for realtime trains

- **Objective:** Draw realtime vehicles in non-bus modes (metro, tram, rail, ferry) as the rotated rectangle filled with their delay colour.
- **Guidance:**
  - Split the realtime layers into a circle layer for buses and a symbol layer for other modes. The symbol layer uses `SCHEDULED_ICON_ID`, with `icon-color` set to the delay colour and `icon-rotate` set to the bearing.
  - When the feed has no bearing, the vehicle carries `bearing: null` and the icon falls back to 0. Note this in `docs/PLAN.md`.
  - The click and hover handlers include the new layer.
  - If the Task 4 sample shows no realtime trains, this still applies to TTC streetcars, if they are in the realtime feed.
- **Tests:** layers split by mode; the GeoJSON includes the bearing; mode filters cover both layers.
- **Demo:** TTC realtime trains or streetcars appear as coloured rectangles, and buses remain circles.

### Task 8: Docs

- **Objective:** Make the docs match the new structure.
- **Guidance:**
  - `docs/PLAN.md`: the new architecture, directory structure and agency config format, plus the TTC findings.
  - New future goals:
    - service alerts (the URLs are already in config)
    - moving the notices to a collapsed area, with TransLink's notice kept visible because its terms forbid hiding it
  - README: how to add an agency (config file, `gtfs-static/<id>/`, build, sample) and the per-agency commands.
- **Demo:** A new reader can add a third agency by following the README.
