import { STM_LICENCE_URL, STM_NOTICE } from "../attribution";
import { agencyPaths, type AgencyConfig } from "./types";

export const stm: AgencyConfig = {
  id: "stm",
  name: "STM",
  city: "Montréal",
  center: [-73.6, 45.52],
  zoom: 11,
  ...agencyPaths("stm"),
  excludedRouteTypes: [],
  // The realtime feed has buses only; the metro is shown from the schedule.
  scheduledModes: ["metro"],
  // trip_headsign is only a direction ("Ouest") or, for the métro, the terminus station.
  prefixRouteToHeadsign: true,
  modeLabels: { bus: "Bus", metro: "Métro" },
  notice: { text: STM_NOTICE, href: STM_LICENCE_URL },
  // GTFS-RT v2 (v1 was retired in 2021). Keys come from the STM developer portal
  // (portail.developpeurs.stm.info); only the API key is used, sent in the `apikey` header.
  // Limit: 10,000 requests/day per account, shared with the transit-data collector's key.
  realtime: {
    positions: "https://api.stm.info/pub/od/gtfs-rt/ic/v2/vehiclePositions",
    tripUpdates: "https://api.stm.info/pub/od/gtfs-rt/ic/v2/tripUpdates",
    auth: { type: "header", header: "apikey", envVar: "STM_API_KEY" },
  },
};
