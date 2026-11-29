import { describe, expect, it, vi } from "vitest";
import { fillMissingImage, type MissingImageHost } from "../app/components/missingImages";

function fakeMap(existing: string[] = []) {
  const images = new Set(existing);
  const map: MissingImageHost = {
    hasImage: (id) => images.has(id),
    addImage: vi.fn((id: string) => void images.add(id)),
  };
  return map;
}

describe("fillMissingImage", () => {
  it("adds a 1×1 transparent image for a missing basemap icon", () => {
    const map = fakeMap();
    fillMissingImage(map, "office");
    expect(map.addImage).toHaveBeenCalledWith("office", { width: 1, height: 1, data: new Uint8Array(4) });
  });

  it("leaves our own icons and existing images alone", () => {
    const map = fakeMap(["cafe"]);
    fillMissingImage(map, "cafe");
    fillMissingImage(map, "scheduled-vehicle", new Set(["scheduled-vehicle"]));
    fillMissingImage(map, "");
    expect(map.addImage).not.toHaveBeenCalled();
  });
});
