// Geometry along a shape (polyline) measured by cumulative distance.
// Pure, framework-free: used by the GTFS build, the scheduled-vehicle positions in the browser,
// and later smooth movement for realtime vehicles.

/** [lon, lat] */
export type LonLat = readonly [number, number] | number[];

const EARTH_RADIUS_KM = 6371.0088;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in km. */
export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Cumulative distance in km at each point, starting at 0. */
export function cumulativeDistancesKm(coords: readonly LonLat[]): number[] {
  const dists: number[] = [];
  let total = 0;
  coords.forEach((c, i) => {
    if (i > 0) total += haversineKm(coords[i - 1], c);
    dists.push(total);
  });
  return dists;
}

/** Bearing from a to b in degrees clockwise from north, 0–360 (flat approximation, fine at city scale). */
export function bearingDeg(a: LonLat, b: LonLat): number {
  const dx = (b[0] - a[0]) * Math.cos(toRad((a[1] + b[1]) / 2));
  const dy = b[1] - a[1];
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export interface PointOnShape {
  lon: number;
  lat: number;
  /** Direction of travel along the shape at this point, degrees clockwise from north. */
  bearing: number;
}

/** Index i of the segment [i, i+1] that contains distance d (binary search; dists ascending). */
function segmentIndex(dists: readonly number[], d: number): number {
  let lo = 0;
  let hi = dists.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dists[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Point at distance `d` along a shape. `dists[i]` is the cumulative distance at `coords[i]`
 * (ascending, same units as `d`). `d` is clamped to the shape's ends.
 */
export function pointAtDistance(coords: readonly LonLat[], dists: readonly number[], d: number): PointOnShape {
  if (coords.length === 0) throw new Error("pointAtDistance: empty shape");
  if (coords.length === 1) return { lon: coords[0][0], lat: coords[0][1], bearing: 0 };
  const i = segmentIndex(dists, d);
  const a = coords[i];
  const b = coords[i + 1];
  const span = dists[i + 1] - dists[i];
  const t = span > 0 ? Math.min(1, Math.max(0, (d - dists[i]) / span)) : 0;
  return {
    lon: a[0] + (b[0] - a[0]) * t,
    lat: a[1] + (b[1] - a[1]) * t,
    bearing: bearingDeg(a, b),
  };
}

/**
 * Distance along the shape of the point on it closest to (lon, lat), ignoring parts of the
 * shape before `minDist` (keeps successive stops in order on looping shapes).
 * Inverse of `pointAtDistance`; flat approximation.
 */
export function distanceAlongShape(
  coords: readonly LonLat[],
  dists: readonly number[],
  lon: number,
  lat: number,
  minDist = 0,
): number {
  const kx = Math.cos(toRad(lat));
  let best = Infinity;
  let bestDist = Math.max(minDist, dists[0] ?? 0);
  for (let i = 0; i + 1 < coords.length; i++) {
    if (dists[i + 1] < minDist) continue;
    const ax = coords[i][0] * kx;
    const ay = coords[i][1];
    const bx = coords[i + 1][0] * kx;
    const by = coords[i + 1][1];
    const px = lon * kx;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    // Only the part of this segment at or after minDist.
    const span = dists[i + 1] - dists[i];
    const tMin = span > 0 ? Math.min(1, Math.max(0, (minDist - dists[i]) / span)) : 0;
    const t = len2 > 0 ? Math.min(1, Math.max(tMin, ((px - ax) * dx + (lat - ay) * dy) / len2)) : tMin;
    const qx = ax + dx * t - px;
    const qy = ay + dy * t - lat;
    const sq = qx * qx + qy * qy;
    if (sq < best) {
      best = sq;
      bestDist = Math.max(minDist, dists[i] + (dists[i + 1] - dists[i]) * t);
    }
  }
  return bestDist;
}
