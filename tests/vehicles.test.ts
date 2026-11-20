import { describe, expect, it } from "vitest";
import { formatAge, formatDelay, isStale, STALE_AFTER_MS } from "../lib/realtime/format";

describe("formatDelay", () => {
  it("treats ±60 s as on time", () => {
    expect(formatDelay(0)).toBe("On time");
    expect(formatDelay(60)).toBe("On time");
    expect(formatDelay(-60)).toBe("On time");
  });

  it("rounds to whole minutes, late or early", () => {
    expect(formatDelay(61)).toBe("1 min late");
    expect(formatDelay(150)).toBe("3 min late");
    expect(formatDelay(-181)).toBe("3 min early");
    expect(formatDelay(1532)).toBe("26 min late");
  });

  it("shows No data for null", () => {
    expect(formatDelay(null)).toBe("No data");
    expect(formatDelay(NaN)).toBe("No data");
  });
});

describe("formatAge", () => {
  const now = 1_795_058_200_000;
  it("formats seconds, minutes and hours", () => {
    expect(formatAge(1_795_058_175, now)).toBe("25 s ago");
    expect(formatAge(1_795_058_200 - 597, now)).toBe("9 min ago");
    expect(formatAge(1_795_058_200 - 7300, now)).toBe("2 h ago");
  });

  it("clamps future timestamps and handles null", () => {
    expect(formatAge(1_795_058_300, now)).toBe("0 s ago");
    expect(formatAge(null, now)).toBe("unknown");
  });
});

describe("isStale", () => {
  it("is stale with no data or old data", () => {
    expect(isStale(null, 1000)).toBe(true);
    expect(isStale(0, STALE_AFTER_MS + 1)).toBe(true);
    expect(isStale(0, STALE_AFTER_MS)).toBe(false);
  });
});
