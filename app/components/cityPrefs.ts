// Which cities are on, saved in localStorage. Stored as the list of cities turned OFF, so an
// agency added later starts on for everyone.
import type { Mode } from "@/lib/gtfs/types";

export const CITY_PREFS_KEY = "transit-map:cities";

interface StoredPrefs {
  version: 1;
  disabled: string[];
}

/**
 * Enabled agency ids from the stored value. Bad JSON, a wrong shape or a missing value turn
 * every city on; unknown ids are ignored; ids not mentioned (e.g. new agencies) are on.
 */
export function parseEnabledCities(raw: string | null, agencyIds: readonly string[]): Set<string> {
  const enabled = new Set(agencyIds);
  if (!raw) return enabled;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return enabled;
  }
  const disabled = (parsed as Partial<StoredPrefs> | null)?.disabled;
  if (!Array.isArray(disabled)) return enabled;
  for (const id of disabled) if (typeof id === "string") enabled.delete(id);
  return enabled;
}

export function serializeEnabledCities(enabled: ReadonlySet<string>, agencyIds: readonly string[]): string {
  const prefs: StoredPrefs = { version: 1, disabled: agencyIds.filter((id) => !enabled.has(id)) };
  return JSON.stringify(prefs);
}

/** Mode filter for one agency: null when every mode present is shown (no filter needed). */
export function shownModes(modes: readonly Mode[], visible: ReadonlySet<Mode>): Mode[] | null {
  return modes.every((m) => visible.has(m)) ? null : modes.filter((m) => visible.has(m));
}

export function readStoredCities(agencyIds: readonly string[]): Set<string> {
  try {
    return parseEnabledCities(window.localStorage.getItem(CITY_PREFS_KEY), agencyIds);
  } catch {
    // Storage blocked (privacy mode, sandboxed iframe): use the default.
    return new Set(agencyIds);
  }
}

export function storeCities(enabled: ReadonlySet<string>, agencyIds: readonly string[]): void {
  try {
    window.localStorage.setItem(CITY_PREFS_KEY, serializeEnabledCities(enabled, agencyIds));
  } catch {
    // Not saved; the choice still applies for this visit.
  }
}
