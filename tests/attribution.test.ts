import { describe, expect, it } from "vitest";
import { TRANSLINK_NOTICE, STM_LICENCE_URL, STM_NOTICE, TTC_LICENCE_URL, TTC_NOTICE } from "../lib/attribution";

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

describe("STM_NOTICE", () => {
  it("credits the STM as the source under CC BY 4.0, linked to the licence", () => {
    expect(STM_NOTICE).toBe("Source : Société de transport de Montréal (STM). Données sous licence CC BY 4.0.");
    expect(STM_LICENCE_URL).toBe("https://creativecommons.org/licenses/by/4.0/");
  });
});
