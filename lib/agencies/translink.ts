import { TRANSLINK_NOTICE } from "../attribution";
import { agencyPaths, type AgencyConfig } from "./types";

export const translink: AgencyConfig = {
  id: "translink",
  name: "TransLink",
  city: "Vancouver",
  center: [-123.1, 49.25],
  zoom: 10,
  ...agencyPaths("translink"),
  // 715 = HandyDART (on-demand service with no fixed route).
  excludedRouteTypes: [715],
  // The realtime feed only has buses.
  scheduledModes: ["metro", "rail", "ferry"],
  modeLabels: { bus: "Bus", metro: "SkyTrain", rail: "West Coast Express", ferry: "SeaBus" },
  notice: { text: TRANSLINK_NOTICE },
  realtime: {
    positions: "https://gtfsapi.translink.ca/v3/gtfsposition",
    tripUpdates: "https://gtfsapi.translink.ca/v3/gtfsrealtime",
    // alerts: not set yet; the URL is to be confirmed (alerts are out of scope for now).
    auth: { type: "query", param: "apikey", envVar: "TRANSLINK_API_KEY" },
  },
};
