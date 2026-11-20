// Usage: npm run schedule:now [-- <ISO time or epoch ms> [<schedule.json>]]
// Prints how many scheduled vehicles (SkyTrain, WCE, SeaBus) are running, per line.
import { readFileSync } from "node:fs";
import { prepareSchedule, scheduledVehiclesAt } from "../lib/schedule/positions";
import type { ScheduleFile } from "../lib/schedule/types";

const [when, file = "public/gtfs/schedule.json"] = process.argv.slice(2);
// An ISO time, or epoch milliseconds.
const nowMs = !when ? Date.now() : /^\d+$/.test(when) ? Number(when) : Date.parse(when);
if (!Number.isFinite(nowMs)) {
  console.error(`Invalid time: ${when}`);
  process.exit(1);
}

const schedule = JSON.parse(readFileSync(file, "utf8")) as ScheduleFile;
const vehicles = scheduledVehiclesAt(prepareSchedule(schedule), nowMs);
const counts = new Map<string, number>();
for (const v of vehicles) counts.set(v.label, (counts.get(v.label) ?? 0) + 1);

const local = new Date(nowMs).toLocaleString("en-CA", { timeZone: schedule.timezone });
console.log(`${local} (${schedule.timezone}), feed ${schedule.feedVersion}: ${vehicles.length} scheduled vehicles`);
for (const [label, n] of [...counts].sort()) console.log(`  ${label}: ${n}`);
