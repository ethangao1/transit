import { findAgency } from "@/lib/agencies";
import { vehiclesResultToResponse } from "@/lib/realtime/loadVehicles";
import { getVehicles } from "./getVehicles";

/**
 * GET /api/agencies/<agency>/vehicles → { generatedAt, feedTimestamp, vehicles }
 * (see lib/realtime/types.ts). 404 for an unknown agency or one without realtime feeds.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/agencies/[agency]/vehicles">) {
  const { agency: agencyId } = await ctx.params;
  const agency = findAgency(agencyId);
  if (!agency?.realtime) {
    return vehiclesResultToResponse({ ok: false, kind: "not_found", message: "Unknown agency or no realtime data" });
  }
  return vehiclesResultToResponse(await getVehicles(agency.id));
}
