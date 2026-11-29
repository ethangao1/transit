// The OpenFreeMap "liberty" basemap names POI icons after the OpenMapTiles class (e.g. "office",
// "atm", "kindergarten"), but its sprite has no icon for some classes. MapLibre then logs
// `Image "office" could not be loaded` for every such POI. Answering `styleimagemissing` with a
// transparent image silences that; those POIs keep their text label, just without an icon.

/** The parts of a MapLibre map this module uses (a fake one in tests). */
export interface MissingImageHost {
  hasImage(id: string): boolean;
  addImage(id: string, image: { width: number; height: number; data: Uint8Array }): void;
}

/**
 * Adds a 1×1 transparent image for `id`, unless it already exists or is one of `ownIds` (our own
 * icons, never replaced, so a real bug such as an icon that wasn't added still shows its warning).
 */
export function fillMissingImage(map: MissingImageHost, id: string, ownIds: ReadonlySet<string> = new Set()): void {
  if (!id || ownIds.has(id) || map.hasImage(id)) return;
  map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
}
