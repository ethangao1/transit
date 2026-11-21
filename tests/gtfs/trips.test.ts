import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseRoutes } from "../../scripts/gtfs/routes";
import { parseTrips } from "../../scripts/gtfs/trips";

const dir = path.join(import.meta.dirname, "../fixtures/gtfs/translink");
const { routes } = parseRoutes(readFileSync(path.join(dir, "routes.txt"), "utf8"), [715]);
const { trips, skippedCount } = parseTrips(readFileSync(path.join(dir, "trips.txt"), "utf8"), routes);

describe("parseTrips", () => {
  it("maps trip_id to route, headsign, direction, shape and service", () => {
    expect(trips["15440288"]).toEqual({
      routeId: "6612",
      headsign: "2 Macdonald/To Burrard Station",
      directionId: 0,
      shapeId: "321154",
      serviceId: "1",
    });
  });

  it("keeps quoted headsigns containing commas", () => {
    expect(trips["15440300"]).toMatchObject({ headsign: "2 Macdonald, To Downtown", directionId: 1, serviceId: "2" });
  });

  it("uses null for a missing direction_id", () => {
    expect(trips["16000001"]).toMatchObject({ routeId: "30053", directionId: null, shapeId: "340001" });
  });

  it("drops trips on excluded routes", () => {
    expect(trips.HD1).toBeUndefined();
    expect(skippedCount).toBe(1);
    expect(Object.keys(trips)).toHaveLength(4);
  });
});
