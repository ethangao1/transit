import { readFileSync } from "node:fs";
import path from "node:path";
import { AGENCIES } from "@/lib/agencies";
import type { FeedMeta, Mode } from "@/lib/gtfs/types";
import TransitMap from "./components/TransitMap";

/**
 * Modes present in an agency's data, in toggle order (written to meta.json by gtfs:build).
 * A synchronous read is a predictable value under cacheComponents, so it's done during the
 * prerender and only the mode list reaches the client.
 */
function agencyModes(agencyId: string): Mode[] {
  // data/gtfs/<id> (the agency's dataDir), with literal segments so file tracing stays scoped.
  const file = path.join(process.cwd(), "data", "gtfs", agencyId, "meta.json");
  const meta = JSON.parse(readFileSync(file, "utf8")) as FeedMeta;
  return meta.modes;
}

export default function Home() {
  // Only one agency is drawn for now; multi-agency rendering comes later (docs/multi-agency.md).
  const agency = AGENCIES[0];
  return (
    <main className="relative min-h-0 flex-1">
      <TransitMap agencyId={agency.id} modes={agencyModes(agency.id)} />
    </main>
  );
}
