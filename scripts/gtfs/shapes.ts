import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import type { Feature, FeatureCollection, MultiLineString, Position } from "geojson";
import type { Mode, RouteFeatureProperties, RoutesById, TripsById } from "../../lib/gtfs/types";
import type { CsvRow } from "./csv";

/** Decimal places kept for coordinates (5 ≈ 1 m). */
export const COORD_PRECISION = 5;

/** Draw order in the output: buses first so rail and ferry sit on top by default. */
const MODE_ORDER: Record<Mode, number> = { bus: 0, other: 1, ferry: 2, rail: 3, skytrain: 4 };

export type ShapesById = Map<string, Position[]>;

export function roundCoord(value: number): number {
  const factor = 10 ** COORD_PRECISION;
  return Math.round(value * factor) / factor;
}

/** Streams shapes.txt as row objects without loading the whole file. */
export function streamCsvRows(file: string): AsyncIterable<CsvRow> {
  return createReadStream(file).pipe(
    parse({ columns: true, bom: true, skip_empty_lines: true, trim: true }),
  );
}

/**
 * Groups shape points by shape_id, ordered by shape_pt_sequence (numeric).
 * Coordinates are `[lon, lat]`, rounded; consecutive points that round to the same
 * position are dropped. Only shapes in `wanted` are kept, when given.
 */
export async function collectShapes(
  rows: Iterable<CsvRow> | AsyncIterable<CsvRow>,
  wanted?: ReadonlySet<string>,
): Promise<ShapesById> {
  const points = new Map<string, { seq: number; lon: number; lat: number }[]>();

  for await (const row of rows) {
    const id = row.shape_id;
    if (wanted && !wanted.has(id)) continue;
    const lat = Number(row.shape_pt_lat);
    const lon = Number(row.shape_pt_lon);
    const seq = Number(row.shape_pt_sequence);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(seq)) continue;
    let list = points.get(id);
    if (!list) points.set(id, (list = []));
    list.push({ seq, lon, lat });
  }

  const shapes: ShapesById = new Map();
  for (const [id, list] of points) {
    list.sort((a, b) => a.seq - b.seq);
    const line: Position[] = [];
    for (const p of list) {
      const pos: Position = [roundCoord(p.lon), roundCoord(p.lat)];
      const prev = line[line.length - 1];
      if (prev && prev[0] === pos[0] && prev[1] === pos[1]) continue;
      line.push(pos);
    }
    if (line.length >= 2) shapes.set(id, line);
  }
  return shapes;
}

/** Unique shape ids per route, in first-seen order. */
export function shapeIdsByRoute(trips: TripsById): Map<string, string[]> {
  const byRoute = new Map<string, Set<string>>();
  for (const trip of Object.values(trips)) {
    if (!trip.shapeId) continue;
    let set = byRoute.get(trip.routeId);
    if (!set) byRoute.set(trip.routeId, (set = new Set()));
    set.add(trip.shapeId);
  }
  return new Map([...byRoute].map(([routeId, set]) => [routeId, [...set]]));
}

export type RouteFeature = Feature<MultiLineString, RouteFeatureProperties>;

export interface RoutesGeoJsonResult {
  geojson: FeatureCollection<MultiLineString, RouteFeatureProperties>;
  /** Routes that ended up with no geometry (no trips or no shape points). */
  routesWithoutShapes: string[];
  /** Shapes skipped because another shape on the same route had identical geometry. */
  duplicateShapeCount: number;
}

/**
 * One MultiLineString feature per route, made of that route's distinct shapes.
 * Feature `id` is the routeId.
 */
export function buildRoutesGeoJson(
  routes: RoutesById,
  trips: TripsById,
  shapes: ShapesById,
): RoutesGeoJsonResult {
  const shapeIds = shapeIdsByRoute(trips);
  const features: RouteFeature[] = [];
  const routesWithoutShapes: string[] = [];
  let duplicateShapeCount = 0;

  for (const route of Object.values(routes)) {
    const seen = new Set<string>();
    const lines: Position[][] = [];
    for (const shapeId of shapeIds.get(route.routeId) ?? []) {
      const line = shapes.get(shapeId);
      if (!line) continue;
      const key = JSON.stringify(line);
      if (seen.has(key)) {
        duplicateShapeCount++;
        continue;
      }
      seen.add(key);
      lines.push(line);
    }
    if (lines.length === 0) {
      routesWithoutShapes.push(route.routeId);
      continue;
    }
    features.push({
      type: "Feature",
      id: route.routeId,
      properties: {
        routeId: route.routeId,
        shortName: route.shortName,
        longName: route.longName,
        mode: route.mode,
        color: route.color,
        hasCustomColor: route.hasCustomColor,
      },
      geometry: { type: "MultiLineString", coordinates: lines },
    });
  }

  features.sort(
    (a, b) =>
      MODE_ORDER[a.properties.mode] - MODE_ORDER[b.properties.mode] ||
      a.properties.routeId.localeCompare(b.properties.routeId, "en", { numeric: true }),
  );

  return {
    geojson: { type: "FeatureCollection", features },
    routesWithoutShapes,
    duplicateShapeCount,
  };
}
