// The rotated-rectangle vehicle icon, shared by scheduled vehicles and realtime trains.
// Added to the map once (TransitMap), as an SDF image so each layer can colour it.

/** Image id on the map. */
export const SCHEDULED_ICON_ID = "scheduled-vehicle";

/** Icon pixel ratio: the image is drawn at 2× for sharp edges on high-DPI screens. */
export const SCHEDULED_ICON_PIXEL_RATIO = 2;

/**
 * SDF image of a rounded rectangle pointing up (north), so `icon-rotate` = bearing turns it
 * along the track and `icon-color` fills it with the route colour. MapLibre reads SDF alpha
 * as distance: 192 is the edge, 32 per pixel (its SDF_PX = 8 with a 0.75 cutoff), and the
 * padding leaves room for the halo.
 */
export function scheduledVehicleIcon(): { width: number; height: number; data: Uint8ClampedArray } {
  const r = SCHEDULED_ICON_PIXEL_RATIO;
  const halfW = 3.5 * r; // 7 × 18 px rectangle at 1×
  const halfH = 9 * r;
  const corner = 1.5 * r;
  const pad = 12;
  const width = Math.ceil(halfW * 2 + pad * 2);
  const height = Math.ceil(halfH * 2 + pad * 2);
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Signed distance to a rounded rectangle (negative inside).
      const qx = Math.abs(x + 0.5 - cx) - (halfW - corner);
      const qy = Math.abs(y + 0.5 - cy) - (halfH - corner);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = 192 - 32 * outside;
    }
  }
  return { width, height, data };
}
