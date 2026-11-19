import type { AddLayerObject, ExpressionSpecification } from "maplibre-gl";

export const ROUTES_SOURCE_ID = "routes";
export const ROUTES_URL = "/gtfs/routes.geojson";

/** Layer ids, in draw order (buses underneath rail and ferry). */
export const ROUTE_LAYER_IDS = { bus: "routes-bus", rapid: "routes-rapid" } as const;

const isBus: ExpressionSpecification = ["==", ["get", "mode"], "bus"];

/**
 * Layer id to insert route layers before: the first label layer after the basemap's last
 * non-label layer. Routes then draw above all roads, bridges, buildings and boundaries,
 * but below the place and street name labels. Returns undefined (= top) if there are no labels.
 */
export function routeLayerBeforeId(layers: { id: string; type: string }[]): string | undefined {
  let lastNonSymbol = -1;
  layers.forEach((l, i) => {
    if (l.type !== "symbol") lastNonSymbol = i;
  });
  return layers[lastNonSymbol + 1]?.id;
}

function widthByZoom(atZoom10: number, atZoom16: number): ExpressionSpecification {
  return ["interpolate", ["linear"], ["zoom"], 10, atZoom10, 16, atZoom16];
}

/** Bus routes thin, SkyTrain / West Coast Express / SeaBus thicker and on top. */
export const ROUTE_LAYERS: AddLayerObject[] = [
  {
    id: ROUTE_LAYER_IDS.bus,
    type: "line",
    source: ROUTES_SOURCE_ID,
    filter: isBus,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": widthByZoom(1.2, 4),
      "line-opacity": 0.75,
    },
  },
  {
    id: ROUTE_LAYER_IDS.rapid,
    type: "line",
    source: ROUTES_SOURCE_ID,
    filter: ["!", isBus],
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": widthByZoom(3.5, 8),
      "line-opacity": 0.95,
    },
  },
];
