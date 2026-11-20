import { describe, expect, it } from "vitest";
import {
  bearingDeg,
  cumulativeDistancesKm,
  distanceAlongShape,
  haversineKm,
  pointAtDistance,
} from "../../lib/geo/alongShape";

// An L-shaped line: north 1 unit, then east 1 unit.
const coords: [number, number][] = [
  [-123, 49],
  [-123, 49.01],
  [-122.99, 49.01],
];
const dists = [0, 1, 2];

describe("haversineKm / cumulativeDistancesKm", () => {
  it("measures ~1.11 km per 0.01° of latitude", () => {
    expect(haversineKm([-123, 49], [-123, 49.01])).toBeCloseTo(1.112, 3);
    const d = cumulativeDistancesKm(coords);
    expect(d[0]).toBe(0);
    expect(d[1]).toBeCloseTo(1.112, 3);
    expect(d[2]).toBeCloseTo(1.112 + 0.7295, 2);
  });
});

describe("bearingDeg", () => {
  it("is 0 for north, 90 for east, 180 for south, 270 for west", () => {
    expect(bearingDeg([-123, 49], [-123, 49.1])).toBeCloseTo(0);
    expect(bearingDeg([-123, 49], [-122.9, 49])).toBeCloseTo(90);
    expect(bearingDeg([-123, 49.1], [-123, 49])).toBeCloseTo(180);
    expect(bearingDeg([-122.9, 49], [-123, 49])).toBeCloseTo(270);
  });
});

describe("pointAtDistance", () => {
  it("interpolates within a segment and gives its bearing", () => {
    const p = pointAtDistance(coords, dists, 0.5);
    expect(p.lon).toBeCloseTo(-123);
    expect(p.lat).toBeCloseTo(49.005);
    expect(p.bearing).toBeCloseTo(0);
    const q = pointAtDistance(coords, dists, 1.25);
    expect(q.lon).toBeCloseTo(-122.9975);
    expect(q.lat).toBeCloseTo(49.01);
    expect(q.bearing).toBeCloseTo(90);
  });

  it("clamps to the ends", () => {
    expect(pointAtDistance(coords, dists, -5)).toMatchObject({ lon: -123, lat: 49 });
    expect(pointAtDistance(coords, dists, 99)).toMatchObject({ lon: -122.99, lat: 49.01, bearing: expect.closeTo(90) });
  });

  it("returns exact vertices", () => {
    expect(pointAtDistance(coords, dists, 1)).toMatchObject({ lon: -123, lat: 49.01 });
  });
});

describe("distanceAlongShape", () => {
  it("projects a point onto the nearest segment", () => {
    expect(distanceAlongShape(coords, dists, -123.0001, 49.005)).toBeCloseTo(0.5, 2);
    expect(distanceAlongShape(coords, dists, -122.995, 49.0105)).toBeCloseTo(1.5, 2);
  });

  it("ignores the part of the shape before minDist", () => {
    // A shape that goes north and comes back: the start point is also the end.
    const loop: [number, number][] = [
      [-123, 49],
      [-123, 49.01],
      [-123.0001, 49],
    ];
    expect(distanceAlongShape(loop, [0, 1, 2], -123, 49)).toBeCloseTo(0);
    expect(distanceAlongShape(loop, [0, 1, 2], -123, 49, 1)).toBeGreaterThan(1.9);
  });
});
