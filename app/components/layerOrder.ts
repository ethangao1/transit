// Draw order across agencies. Two empty "anchor" layers are added once on map load, above
// everything else. Each agency inserts its scheduled-vehicle layers before `anchor-scheduled`
// and its realtime layers before `anchor-realtime`, so for any order of turning cities on:
// routes (below basemap labels) < scheduled vehicles < realtime vehicles.
import type { BackgroundLayerSpecification } from "maplibre-gl";

export const ANCHOR_IDS = { scheduled: "anchor-scheduled", realtime: "anchor-realtime" } as const;

export type VehicleLayerKind = keyof typeof ANCHOR_IDS;

/** Invisible layers that only mark positions in the layer list. Add in this order, on top. */
export const ANCHOR_LAYERS: BackgroundLayerSpecification[] = [
  { id: ANCHOR_IDS.scheduled, type: "background", layout: { visibility: "none" } },
  { id: ANCHOR_IDS.realtime, type: "background", layout: { visibility: "none" } },
];

/** Layer id to insert an agency's vehicle layers of `kind` before. */
export function vehicleLayerBeforeId(kind: VehicleLayerKind): string {
  return ANCHOR_IDS[kind];
}
