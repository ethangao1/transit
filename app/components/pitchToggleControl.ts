import type { IControl, Map as MapLibreMap } from "maplibre-gl";

/** Pitch used for the 3D view. The OpenFreeMap style extrudes buildings from about zoom 14. */
const TILTED_PITCH = 60;
const TILTED_BEARING = -20;

/**
 * Map button that toggles between a flat top-down view and a tilted 3D view.
 * The label follows the map's pitch, so it stays correct when the user tilts by dragging.
 */
export class PitchToggleControl implements IControl {
  private map?: MapLibreMap;
  private container?: HTMLDivElement;
  private button?: HTMLButtonElement;

  private readonly sync = () => {
    if (!this.map || !this.button) return;
    const tilted = this.map.getPitch() > 0;
    // The label names the view the button switches to.
    this.button.textContent = tilted ? "2D" : "3D";
    this.button.title = tilted ? "Switch to 2D view" : "Switch to 3D view";
    this.button.setAttribute("aria-label", this.button.title);
    this.button.setAttribute("aria-pressed", String(tilted));
  };

  private readonly toggle = () => {
    if (!this.map) return;
    if (this.map.getPitch() > 0) this.map.easeTo({ pitch: 0, bearing: 0 });
    else this.map.easeTo({ pitch: TILTED_PITCH, bearing: TILTED_BEARING });
  };

  onAdd(map: MapLibreMap): HTMLElement {
    this.map = map;
    this.container = document.createElement("div");
    this.container.className = "maplibregl-ctrl maplibregl-ctrl-group";
    this.button = document.createElement("button");
    this.button.type = "button";
    this.button.className = "text-xs font-bold text-zinc-900";
    this.button.addEventListener("click", this.toggle);
    this.container.append(this.button);
    map.on("pitch", this.sync);
    this.sync();
    return this.container;
  }

  onRemove(): void {
    this.map?.off("pitch", this.sync);
    this.button?.removeEventListener("click", this.toggle);
    this.container?.remove();
    this.map = undefined;
    this.container = undefined;
    this.button = undefined;
  }
}
