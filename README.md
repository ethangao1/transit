# Live Transit Map

Map of every route of several transit agencies (today TransLink in Metro Vancouver, the TTC in
Toronto and the STM in Montréal) with live vehicle positions, destinations and delays. Each city can be turned on or off,
with its own mode toggles. Modes with no realtime data (SkyTrain, SeaBus, West Coast Express, TTC
subway, STM métro) are shown at their scheduled positions. Built with Next.js 16 and MapLibre. Full plan and
findings: [`docs/PLAN.md`](docs/PLAN.md) and [`docs/multi-agency.md`](docs/multi-agency.md).

## Required notices — do not remove

TransLink's data terms require this text to be **prominently displayed**, word for word:

> Route and arrival data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.

It lives in `lib/attribution.ts` (`TRANSLINK_NOTICE`, checked by a unit test). Don't reword it,
hide it (including in a collapsed menu), or let other UI cover it.

TTC data is used under the Open Government Licence – Toronto; its notice (`TTC_NOTICE`) links to
the licence. STM data is CC BY 4.0, crediting the STM as the source (`STM_NOTICE`, linked to the licence). Every agency's notice is shown in the footer on every page (`app/components/DataNotice.tsx`),
whether or not its city is on. The basemap credit (OpenFreeMap / OpenMapTiles / OpenStreetMap) must
stay visible too.

## Setup

Requirements: **Node.js 24.22.3 or later** (required by `gtfs-realtime-bindings`).

1. `npm install`
2. Create `.env` with the API keys the agencies need (never commit it; `.env*` is gitignored).
   TransLink and the STM need one; the TTC needs none:
   ```
   TRANSLINK_API_KEY=your-key-here
   STM_API_KEY=your-key-here
   ```
   The STM key comes from the STM developer portal (portail.developpeurs.stm.info). Its limit
   (10,000 requests/day) is per account and shared with the transit-data collector's key.
3. `npm run dev` and open http://localhost:3000

The generated static data (`data/gtfs/<id>/`, `public/gtfs/<id>/`) is committed, so a fresh clone
runs without the raw GTFS feeds.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Vitest unit tests |
| `npm run lint` | ESLint |
| `npm run gtfs:build [-- <agencyId>]` | Rebuild `data/gtfs/<id>/` and `public/gtfs/<id>/` from `gtfs-static/<id>/`, for one agency or (no id) all of them |
| `npm run schedule:now [-- <agencyId> [<ISO time or epoch ms>]]` | Print how many scheduled vehicles run per line now, or at the given time |
| `npm run feed:sample -- <agencyId>` | Save a live sample of the agency's realtime feeds to `tests/fixtures/realtime/<id>/` and print which fields they contain |

## Updating an agency's static GTFS

Unzip the agency's new GTFS into `gtfs-static/<id>/` (gitignored, not for redistribution), then run
`npm run gtfs:build -- <id>` and commit the regenerated files.

- TransLink publishes every few weeks. HandyDART (route_type 715) is excluded on purpose.
- TTC: use the **Merged GTFS** dataset
  (https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/, `completegtfs.zip`). The
  older "TTC Routes and Schedules" dataset uses different trip_ids from the realtime feeds.
- STM: `https://www.stm.info/sites/default/files/gtfs/gtfs_stm.zip` (redirects to the current file). The
  transit-data project archives each version under its `DATA_DIR/static/stm/`, so you can unzip a copy from there.

## Adding an agency

1. **Config.** Copy `lib/agencies/ttc.ts` to `lib/agencies/<id>.ts` and fill in:
   - `id` (short, lowercase, URL-safe; also the folder name), `name`, `city`, `center` (`[lon, lat]`), `zoom`
   - `...agencyPaths("<id>")`
   - `excludedRouteTypes`: route_type values to drop (usually `[]`)
   - `scheduledModes`: leave `[]` until step 4
   - `prefixRouteToHeadsign: true` if its `trip_headsign` is only a direction ("Ouest") or a terminus, so popups show "24 Sherbrooke – Ouest"
   - `modeLabels`: the agency's names for its modes (others fall back to Bus, Metro, Tram, Rail, Ferry)
   - `notice`: the attribution the data licence requires (put the text in `lib/attribution.ts`), with `href` if it should link to the licence
   - `realtime`: the positions and trip-updates feed URLs (and alerts, if known), with `auth: { type: "none" }`, or `{ type: "query", param: "apikey", envVar: "<ID>_API_KEY" }` for a key in a query parameter, or `{ type: "header", header: "apikey", envVar: "<ID>_API_KEY" }` for a key in an HTTP header. Put the key in `.env`, never in the config. Use `realtime: null` if there are no feeds.
2. **Register** it in `AGENCIES` in `lib/agencies/index.ts` (order = panel order; the first agency is where the map opens).
3. **Static data.** Unzip its GTFS into `gtfs-static/<id>/`, run `npm run gtfs:build -- <id>`, and check the output: route_type counts, routes without shapes, file sizes.
4. **Realtime sample.** Run `npm run feed:sample -- <id>`. Check which modes have vehicles, whether trip_ids match the static data (vehicles should get headsigns), and whether trip updates send `delay` or only `time` (both work). Set `scheduledModes` to the modes with no vehicles in the feed and rebuild.
5. **Check** with `npm run schedule:now -- <id>` (if it has scheduled modes), `curl localhost:3000/api/agencies/<id>/vehicles`, and `npm test`. Add a test like `tests/realtime/ttc.test.ts` for the new fixtures, and record the findings in `docs/PLAN.md`.

No other code should need to change. If the feed breaks the GTFS(-realtime) spec in a way the shared
code can't handle, add a small, named option to the agency config rather than code that checks the
agency id.

## How it works

- `lib/agencies/` holds each agency's config; everything else reads paths, feeds and settings from it.
- `scripts/gtfs/` turns each static GTFS into compact lookups (server: routes, trips, every
  realtime trip's stop times) and route shapes plus the schedule of `scheduledModes` (browser).
- `lib/realtime/` fetches and decodes an agency's GTFS-realtime feeds and merges them with its static
  lookups. Delays come from the feed's `delay`, or from predicted times minus the timetable. It has
  no Next.js imports, so a future push server can reuse it.
- `app/api/agencies/[agency]/vehicles` serves one agency's merged vehicles, cached server-side for
  60 s per agency so all clients share one pair of feed requests. API keys never reach the browser.
- `app/components/TransitMap.tsx` draws the map and the city panel. For each enabled city an
  `AgencyLayer` polls `/api/agencies/<id>/vehicles` every 60 s and adds that city's sources and
  layers; turning a city off removes them and stops its requests.
- Scheduled vehicles: the browser loads `public/gtfs/<id>/schedule.json` once and `lib/schedule/`
  computes each running trip's position about 7 times a second, interpolated along its shape. They're
  rectangles in their route colour, rotated along the track. Realtime buses are circles coloured by
  delay; realtime trains and streetcars are rectangles coloured by delay.
