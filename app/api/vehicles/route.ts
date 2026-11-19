import { vehiclesResultToResponse } from "@/lib/realtime/loadVehicles";
import { getVehicles } from "./getVehicles";

/** GET /api/vehicles → { generatedAt, feedTimestamp, vehicles } (see lib/realtime/types.ts). */
export async function GET() {
  return vehiclesResultToResponse(await getVehicles());
}
