# TransLink Live Map

Map of every TransLink route (bus, SkyTrain, SeaBus, West Coast Express) with live bus positions,
destinations and delays. SkyTrain, SeaBus and West Coast Express have no realtime data, so their
vehicles are shown at their scheduled positions. Built with Next.js 16 and MapLibre. Full plan and findings: [`docs/PLAN.md`](docs/PLAN.md).

## Required notice — do not remove

TransLink's data terms require this text to be **prominently displayed**, word for word:

> Route and arrival data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.

It lives in `lib/attribution.ts` (`TRANSLINK_NOTICE`, checked by a unit test) and is shown in the
footer on every page by `app/layout.tsx`. Don't reword it, hide it, or let other UI cover it. The
basemap credit (OpenFreeMap / OpenMapTiles / OpenStreetMap) must stay visible too.

## Setup

Requirements: **Node.js 24.22.3 or later** (required by `gtfs-realtime-bindings`).

1. `npm install`
2. Create `.env` with your TransLink API key (never commit it; `.env*` is gitignored):
   ```
   TRANSLINK_API_KEY=your-key-here
   ```
3. `npm run dev` and open http://localhost:3000

The generated static data (`data/gtfs/`, `public/gtfs/`) is committed, so a fresh clone runs
without the raw GTFS feed.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Vitest unit tests |
| `npm run lint` | ESLint |
| `npm run gtfs:build` | Rebuild `data/gtfs/*.json`, `public/gtfs/routes.geojson` and `public/gtfs/schedule.json` from `google_transit/` |
| `npm run schedule:now [-- <ISO time or epoch ms>]` | Print how many scheduled vehicles (SkyTrain, WCE, SeaBus) run per line now, or at the given time |
| `npm run feed:sample` | Save a live sample of both realtime feeds to `tests/fixtures/realtime/` and print which fields they contain |

## Updating the static GTFS

TransLink publishes a new static GTFS every few weeks. Unzip it into `google_transit/` (gitignored,
not for redistribution), then run `npm run gtfs:build` and commit the regenerated files.
HandyDART (route_type 715) is excluded on purpose.

## How it works

- `scripts/gtfs/` turns the static GTFS into compact lookups (server) and route shapes (browser).
- `lib/realtime/` fetches and decodes the GTFS-realtime position and trip-update feeds and merges
  them with the static lookups. It has no Next.js imports, so a future push server can reuse it.
- `app/api/vehicles` serves merged vehicles, cached server-side for 15 s so all clients share one
  pair of TransLink requests. The API key never reaches the browser.
- `app/components/TransitMap.tsx` draws routes and vehicles and polls `/api/vehicles` every 15 s.
- Scheduled vehicles: the build writes `public/gtfs/schedule.json` (stop times of SkyTrain, WCE and
  SeaBus trips). The browser loads it once and `lib/schedule/` computes each running trip's position
  about 7 times a second, interpolated along its shape (`lib/geo/alongShape.ts`). They're drawn as
  rectangles in their route colour, rotated along the track; buses are circles coloured by delay.
