// Registry of every agency on the map. To add one: write lib/agencies/<id>.ts and list it here.
import type { Mode } from "../gtfs/types";
import { stm } from "./stm";
import { translink } from "./translink";
import { ttc } from "./ttc";
import type { AgencyConfig } from "./types";

export type { AgencyConfig, AgencyNotice, RealtimeAuth, RealtimeConfig } from "./types";

/** Every agency, in display order. The first one is where the map opens. */
export const AGENCIES: readonly AgencyConfig[] = [translink, ttc, stm];

/** Thrown by getAgency for an id that isn't in the registry. */
export class UnknownAgencyError extends Error {
  constructor(readonly agencyId: string) {
    super(`Unknown agency: ${agencyId}`);
    this.name = "UnknownAgencyError";
  }
}

export function findAgency(id: string): AgencyConfig | undefined {
  return AGENCIES.find((a) => a.id === id);
}

export function getAgency(id: string): AgencyConfig {
  const agency = findAgency(id);
  if (!agency) throw new UnknownAgencyError(id);
  return agency;
}

/** Labels used when an agency doesn't name a mode itself. */
export const GENERIC_MODE_LABELS: Record<Mode, string> = {
  bus: "Bus",
  metro: "Metro",
  tram: "Tram",
  rail: "Rail",
  ferry: "Ferry",
  other: "Other",
};

/** The agency's label for `mode`, or the generic one. */
export function modeLabel(agency: Pick<AgencyConfig, "modeLabels">, mode: Mode): string {
  return agency.modeLabels[mode] ?? GENERIC_MODE_LABELS[mode];
}
