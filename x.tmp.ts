import { readFileSync } from "node:fs";
import { agencyDataDir, getLookups } from "./lib/gtfs/lookups";
import { decodeFeed } from "./lib/realtime/fetchFeeds";
import { buildVehicles } from "./lib/realtime/merge";
for (const id of ["ttc", "translink"]) {
  const d = `tests/fixtures/realtime/${id}`;
  const v = buildVehicles(decodeFeed(readFileSync(`${d}/positions.pb`)), decodeFeed(readFileSync(`${d}/tripupdates.pb`)), await getLookups(agencyDataDir(id)));
  const ds = v.map((x) => x.delaySec).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const q = (p: number) => ds[Math.floor(p * (ds.length - 1))];
  console.log(id, v.length, "with delay", ds.length, "p5/50/95", q(0.05), q(0.5), q(0.95), "min/max", ds[0], ds.at(-1));
}
