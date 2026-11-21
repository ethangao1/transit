import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../../scripts/gtfs/csv";
import {
  DEFAULT_COLORS,
  normalizeColor,
  normalizeShortName,
  parseRoutes,
  routeTypeToMode,
} from "../../scripts/gtfs/routes";

const fixture = readFileSync(path.join(import.meta.dirname, "../fixtures/gtfs/translink/routes.txt"), "utf8");

describe("routeTypeToMode", () => {
  it("maps known GTFS route types", () => {
    expect(routeTypeToMode(3)).toBe("bus");
    expect(routeTypeToMode(1)).toBe("metro");
    expect(routeTypeToMode(2)).toBe("rail");
    expect(routeTypeToMode(4)).toBe("ferry");
    expect(routeTypeToMode(0)).toBe("tram");
  });

  it("maps extended route types by hundred", () => {
    expect(routeTypeToMode(100)).toBe("rail");
    expect(routeTypeToMode(109)).toBe("rail");
    expect(routeTypeToMode(401)).toBe("metro");
    expect(routeTypeToMode(700)).toBe("bus");
    expect(routeTypeToMode(715)).toBe("bus");
    expect(routeTypeToMode(900)).toBe("tram");
    expect(routeTypeToMode(1000)).toBe("ferry");
  });

  it("maps unknown types to other", () => {
    expect(routeTypeToMode(5)).toBe("other");
    expect(routeTypeToMode(200)).toBe("other");
    expect(routeTypeToMode(1100)).toBe("other");
    expect(routeTypeToMode(-1)).toBe("other");
    expect(routeTypeToMode(NaN)).toBe("other");
  });
});

describe("normalizeShortName", () => {
  it("strips zero padding from numeric names", () => {
    expect(normalizeShortName("002", "Macdonald")).toBe("2");
    expect(normalizeShortName("099", "Broadway B-Line")).toBe("99");
    expect(normalizeShortName("100", "Marine Drive")).toBe("100");
  });

  it("keeps a single zero", () => {
    expect(normalizeShortName("000", "x")).toBe("0");
  });

  it("leaves non-numeric names alone", () => {
    expect(normalizeShortName("R5", "Hastings St")).toBe("R5");
    expect(normalizeShortName("WCE", "West Coast Express")).toBe("WCE");
  });

  it("falls back to the long name when empty", () => {
    expect(normalizeShortName("", "Expo Line")).toBe("Expo Line");
    expect(normalizeShortName("  ", "SeaBus")).toBe("SeaBus");
  });
});

describe("normalizeColor", () => {
  it("adds # and lowercases", () => {
    expect(normalizeColor("D04110", "#000000")).toBe("#d04110");
    expect(normalizeColor("#0033A0", "#000000")).toBe("#0033a0");
  });

  it("uses the fallback when empty", () => {
    expect(normalizeColor("", "#4a90d9")).toBe("#4a90d9");
  });
});

describe("parseCsv", () => {
  it("handles CRLF line endings, BOM and quoted fields with commas", () => {
    const text = '\uFEFFa,b,c\r\n1,"x, y",3\r\n\r\n4,5,6\r\n';
    expect(parseCsv(text)).toEqual([
      { a: "1", b: "x, y", c: "3" },
      { a: "4", b: "5", c: "6" },
    ]);
  });
});

describe("parseRoutes", () => {
  const { routes, routeTypeCounts, excludedRouteIds } = parseRoutes(fixture, [715]);

  it("keeps every route type when nothing is excluded", () => {
    const all = parseRoutes(fixture);
    expect(all.routes.HD).toMatchObject({ mode: "bus" });
    expect(all.excludedRouteIds).toEqual([]);
  });

  it("excludes whichever route types it is given", () => {
    const noFerry = parseRoutes(fixture, [4, 715]);
    expect(Object.values(noFerry.routes).some((r) => r.mode === "ferry")).toBe(false);
    expect(noFerry.excludedRouteIds).toContain("HD");
  });

  it("excludes HandyDART (route_type 715)", () => {
    expect(routes.HD).toBeUndefined();
    expect(excludedRouteIds).toEqual(["HD"]);
    expect(routeTypeCounts["715"]).toBeUndefined();
  });

  it("counts included routes per route_type", () => {
    expect(routeTypeCounts).toEqual({ "3": 3, "1": 1, "2": 1, "4": 1 });
  });

  it("builds a bus route with default colours", () => {
    expect(routes["6612"]).toEqual({
      routeId: "6612",
      shortName: "2",
      longName: "Macdonald",
      mode: "bus",
      color: DEFAULT_COLORS.bus,
      hasCustomColor: false,
      textColor: "#ffffff",
    });
  });

  it("keeps given colours", () => {
    expect(routes["6641"]).toMatchObject({ shortName: "99", color: "#d04110", hasCustomColor: true, textColor: "#ffffff" });
    expect(routes["37807"]).toMatchObject({ shortName: "R5", color: "#008522" });
  });

  it("handles SkyTrain, West Coast Express and SeaBus", () => {
    expect(routes["30053"]).toMatchObject({ shortName: "Expo Line", mode: "metro", color: "#0033a0" });
    expect(routes["6770"]).toMatchObject({ shortName: "WCE", mode: "rail", color: "#87189d" });
    expect(routes["6771"]).toMatchObject({ shortName: "SeaBus", mode: "ferry", textColor: "#ffffff" });
  });
});
