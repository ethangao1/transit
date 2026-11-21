"use client";

import { modeLabel, type AgencyConfig } from "@/lib/agencies";
import type { Mode } from "@/lib/gtfs/types";

interface Props {
  agencies: readonly AgencyConfig[];
  /** Modes present in each agency's data. */
  agencyModes: Record<string, readonly Mode[]>;
  /** Enabled agencies; null until saved choices have been read (checkboxes disabled). */
  enabled: ReadonlySet<string> | null;
  visibleModes: Record<string, ReadonlySet<Mode>>;
  onToggleCity: (agencyId: string) => void;
  onToggleMode: (agencyId: string, mode: Mode) => void;
  onGo: (agency: AgencyConfig) => void;
}

/** One block per city: on/off checkbox, "Go" button, and that city's mode checkboxes. */
export default function CityPanel({
  agencies,
  agencyModes,
  enabled,
  visibleModes,
  onToggleCity,
  onToggleMode,
  onGo,
}: Props) {
  return (
    <div className="absolute bottom-8 left-2 flex max-h-[calc(100%-5rem)] flex-col gap-1 overflow-y-auto">
      {agencies.map((agency) => {
        const on = enabled?.has(agency.id) ?? false;
        const modes = agencyModes[agency.id] ?? [];
        const cityInputId = `city-${agency.id}`;
        return (
          <fieldset
            key={agency.id}
            className="rounded bg-white/90 px-2 py-1 text-xs text-zinc-900 shadow"
            aria-labelledby={`${cityInputId}-label`}
          >
            <div className="flex items-center justify-between gap-2">
              <label id={`${cityInputId}-label`} className="flex items-center gap-1 font-semibold">
                <input
                  id={cityInputId}
                  type="checkbox"
                  checked={on}
                  disabled={enabled === null}
                  onChange={() => onToggleCity(agency.id)}
                />
                {agency.city} ({agency.name})
              </label>
              <button
                type="button"
                className="rounded border border-zinc-400 px-1.5 hover:bg-zinc-100"
                onClick={() => onGo(agency)}
                aria-label={`Go to ${agency.city}`}
              >
                Go
              </button>
            </div>
            {on && (
              <div className="ml-4">
                {modes.map((mode) => (
                  <label key={mode} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={visibleModes[agency.id]?.has(mode) ?? true}
                      onChange={() => onToggleMode(agency.id, mode)}
                    />
                    {modeLabel(agency, mode)}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
