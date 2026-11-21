import { describe, expect, it } from "vitest";
import { AGENCIES, findAgency, getAgency, GENERIC_MODE_LABELS, modeLabel, UnknownAgencyError } from "../lib/agencies";
import { TRANSLINK_NOTICE } from "../lib/attribution";

describe("agency registry", () => {
  it("finds registered agencies by id", () => {
    expect(getAgency("translink").name).toBe("TransLink");
    expect(findAgency("translink")).toBe(getAgency("translink"));
  });

  it("rejects unknown ids", () => {
    expect(() => getAgency("nope")).toThrow(UnknownAgencyError);
    expect(() => getAgency("")).toThrow(UnknownAgencyError);
    expect(findAgency("nope")).toBeUndefined();
  });

  it("has unique ids and folders derived from the id", () => {
    expect(new Set(AGENCIES.map((a) => a.id)).size).toBe(AGENCIES.length);
    for (const a of AGENCIES) {
      expect(a.staticDir).toBe(`gtfs-static/${a.id}`);
      expect(a.dataDir).toBe(`data/gtfs/${a.id}`);
      expect(a.publicDir).toBe(`public/gtfs/${a.id}`);
      expect(a.publicUrl).toBe(`/gtfs/${a.id}`);
    }
  });

  it("holds TransLink's build settings and notice", () => {
    const tl = getAgency("translink");
    expect(tl.excludedRouteTypes).toEqual([715]);
    expect([...tl.scheduledModes].sort()).toEqual(["ferry", "metro", "rail"]);
    expect(tl.notice.text).toBe(TRANSLINK_NOTICE);
  });

  it("stores env var names, never key values", () => {
    for (const a of AGENCIES) {
      if (a.realtime?.auth.type === "query") expect(a.realtime.auth.envVar).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
  });
});

describe("modeLabel", () => {
  it("uses the agency's label", () => {
    const tl = getAgency("translink");
    expect(modeLabel(tl, "metro")).toBe("SkyTrain");
    expect(modeLabel(tl, "rail")).toBe("West Coast Express");
    expect(modeLabel(tl, "ferry")).toBe("SeaBus");
  });

  it("falls back to the generic label", () => {
    expect(modeLabel(getAgency("translink"), "tram")).toBe(GENERIC_MODE_LABELS.tram);
    expect(modeLabel({ modeLabels: {} }, "metro")).toBe("Metro");
  });
});
