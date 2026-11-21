import { describe, expect, it } from "vitest";
import { TRANSLINK_NOTICE, TTC_LICENCE_URL, TTC_NOTICE } from "../lib/attribution";

describe("TRANSLINK_NOTICE", () => {
  it("matches TransLink's required wording exactly", () => {
    expect(TRANSLINK_NOTICE).toBe(
      "Route and arrival data used in this product or service is provided by permission of TransLink. " +
        "TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.",
    );
  });
});

describe("TTC_NOTICE", () => {
  it("is the Open Government Licence – Toronto default statement, linked to the licence", () => {
    expect(TTC_NOTICE).toBe("Contains information licensed under the Open Government Licence – Toronto.");
    expect(TTC_LICENCE_URL).toBe("https://open.toronto.ca/open-data-licence/");
  });
});
