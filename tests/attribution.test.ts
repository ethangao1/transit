import { describe, expect, it } from "vitest";
import { TRANSLINK_NOTICE } from "../lib/attribution";

describe("TRANSLINK_NOTICE", () => {
  it("matches TransLink's required wording exactly", () => {
    expect(TRANSLINK_NOTICE).toBe(
      "Route and arrival data used in this product or service is provided by permission of TransLink. " +
        "TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.",
    );
  });
});
