"use client";

import { modeLabel, type AgencyConfig } from "@/lib/agencies";
import type { Mode } from "@/lib/gtfs/types";

interface Props {
  agency: Pick<AgencyConfig, "city" | "modeLabels">;
  modes: readonly Mode[];
  visible: ReadonlySet<Mode>;
  onToggle: (mode: Mode) => void;
}

/** Minimal checkbox list for one agency, one per mode present in its data. */
export default function ModePanel({ agency, modes, visible, onToggle }: Props) {
  if (modes.length === 0) return null;
  return (
    <fieldset className="rounded bg-white/90 px-2 py-1 text-xs text-zinc-900 shadow">
      <legend className="font-semibold">{agency.city}</legend>
      {modes.map((mode) => (
        <label key={mode} className="flex items-center gap-1">
          <input type="checkbox" checked={visible.has(mode)} onChange={() => onToggle(mode)} />
          {modeLabel(agency, mode)}
        </label>
      ))}
    </fieldset>
  );
}
