import { TTC_LICENCE_URL, TTC_NOTICE } from "../attribution";
import { agencyPaths, type AgencyConfig } from "./types";

export const ttc: AgencyConfig = {
  id: "ttc",
  name: "TTC",
  city: "Toronto",
  center: [-79.38, 43.7],
  zoom: 11,
  ...agencyPaths("ttc"),
  excludedRouteTypes: [],
  // Set from a saved feed sample: modes with no vehicles in the realtime feed (docs/PLAN.md).
  scheduledModes: ["metro"],
  modeLabels: { bus: "Bus", metro: "Subway", tram: "Streetcar / LRT" },
  notice: { text: TTC_NOTICE, href: TTC_LICENCE_URL },
  // Static GTFS: the "Merged GTFS – TTC Routes and Schedules" dataset (completegtfs.zip); its
  // trip_ids match the realtime feeds. Realtime: the documented gtfsrt.ttc.ca service. The same
  // feeds are also at bustime.ttc.ca/gtfsrt/{vehicles,trips,alerts} if we need to switch back.
  realtime: {
    positions: "https://gtfsrt.ttc.ca/vehicles/position?format=binary",
    tripUpdates: "https://gtfsrt.ttc.ca/trips/update?format=binary",
    alerts: "https://gtfsrt.ttc.ca/alerts/all?format=binary",
    auth: { type: "none" },
  },
};
