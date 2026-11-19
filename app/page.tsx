import routes from "@/data/gtfs/routes.json";
import type { Mode, RoutesById } from "@/lib/gtfs/types";
import { MODE_ORDER } from "./components/routeLayers";
import TransitMap from "./components/TransitMap";

/** Modes that have at least one route in the generated data, in toggle order. */
function modesInData(data: RoutesById): Mode[] {
  const present = new Set(Object.values(data).map((r) => r.mode));
  return MODE_ORDER.filter((m) => present.has(m));
}

export default function Home() {
  // routes.json is read at build time on the server; only the mode list reaches the client.
  const modes = modesInData(routes as RoutesById);
  return (
    <main className="relative min-h-0 flex-1">
      <TransitMap modes={modes} />
    </main>
  );
}
