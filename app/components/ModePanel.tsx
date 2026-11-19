"use client";

import type { Mode } from "@/lib/gtfs/types";
import { MODE_LABELS } from "./routeLayers";

interface Props {
  modes: readonly Mode[];
  visible: ReadonlySet<Mode>;
  onToggle: (mode: Mode) => void;
}

/** Minimal checkbox list, one per mode present in the data. */
export default function ModePanel({ modes, visible, onToggle }: Props) {
  if (modes.length === 0) return null;
  return (
    <fieldset className="absolute bottom-8 left-2 rounded bg-white/90 px-2 py-1 text-xs text-zinc-900 shadow">
      <legend className="sr-only">Show modes</legend>
      {modes.map((mode) => (
        <label key={mode} className="flex items-center gap-1">
          <input type="checkbox" checked={visible.has(mode)} onChange={() => onToggle(mode)} />
          {MODE_LABELS[mode]}
        </label>
      ))}
    </fieldset>
  );
}
