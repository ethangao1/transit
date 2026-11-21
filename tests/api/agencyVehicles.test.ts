import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGENCIES } from "../../lib/agencies";
import type { VehiclesResult } from "../../lib/realtime/loadVehicles";

// getVehicles uses "use cache" / next/cache, which only work inside Next: mock it.
const getVehicles = vi.fn<(agencyId: string) => Promise<VehiclesResult>>();
vi.mock("@/app/api/agencies/[agency]/vehicles/getVehicles", () => ({ getVehicles }));

const { GET } = await import("../../app/api/agencies/[agency]/vehicles/route");

const call = (agency: string) =>
  GET(new Request(`http://localhost/api/agencies/${agency}/vehicles`), {
    params: Promise.resolve({ agency }),
  } as Parameters<typeof GET>[1]);

describe("GET /api/agencies/[agency]/vehicles", () => {
  beforeEach(() => {
    getVehicles.mockReset();
    getVehicles.mockImplementation(async (agencyId) => ({
      ok: true,
      data: { generatedAt: agencyId.length, feedTimestamp: null, vehicles: [] },
    }));
  });

  it("returns 404 for an unknown agency without loading anything", async () => {
    const res = await call("nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(getVehicles).not.toHaveBeenCalled();
  });

  it("passes each agency's id to getVehicles, so each agency has its own cache entry", async () => {
    const ids = AGENCIES.filter((a) => a.realtime).map((a) => a.id);
    expect(ids).toContain("translink");
    for (const id of ids) expect((await call(id)).status).toBe(200);
    expect(getVehicles.mock.calls).toEqual(ids.map((id) => [id]));
  });

  it("maps upstream errors to 502", async () => {
    getVehicles.mockResolvedValue({ ok: false, kind: "upstream", message: "TransLink positions feed failed: HTTP 503" });
    const res = await call("translink");
    expect(res.status).toBe(502);
  });
});
