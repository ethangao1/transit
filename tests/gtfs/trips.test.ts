import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseRoutes } from "../../scripts/gtfs/routes";
import { parseTrips, routeTitle } from "../../scripts/gtfs/trips";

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

describe("prefixRouteToHeadsign", () => {
  const stmRoutes = {
    "24": { routeId: "24", shortName: "24", longName: "Sherbrooke", mode: "bus", color: "#009ee0", hasCustomColor: true, textColor: "#ffffff" },
    "1": { routeId: "1", shortName: "1", longName: "Ligne 1 - Verte", mode: "metro", color: "#00b300", hasCustomColor: true, textColor: "#ffffff" },
  } as const;
  const csv = [
    "route_id,service_id,trip_id,trip_headsign,direction_id,shape_id",
    "24,S,a,Ouest,0,24_23",
    "1,S,b,Station Honoré-Beaugrand,0,1_1071",
    "24,S,c,,1,24_24",
  ].join("\n");

  it("puts the route before each headsign", () => {
    const { trips } = parseTrips(csv, stmRoutes, { prefixRouteToHeadsign: true });
    expect(trips.a.headsign).toBe("24 Sherbrooke – Ouest");
    expect(trips.b.headsign).toBe("Ligne 1 - Verte – Station Honoré-Beaugrand");
    expect(trips.c.headsign).toBe("24 Sherbrooke");
  });

  it("leaves headsigns alone by default", () => {
    expect(parseTrips(csv, stmRoutes).trips.a.headsign).toBe("Ouest");
  });

  it("routeTitle avoids repeating the number", () => {
    expect(routeTitle({ shortName: "10", longName: "De Lorimier" })).toBe("10 De Lorimier");
    expect(routeTitle({ shortName: "1", longName: "Ligne 1 - Verte" })).toBe("Ligne 1 - Verte");
    expect(routeTitle({ shortName: "99", longName: "" })).toBe("99");
  });
});
