// Saves a live sample of an agency's realtime feeds as test fixtures and prints which fields
// they populate. Usage: npm run feed:sample -- <agencyId>
// Writes tests/fixtures/realtime/<agencyId>/. API keys (if the agency needs one) come from .env.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAgency } from "../lib/agencies";
import { decodeFeed, fetchFeedBytes } from "../lib/realtime/fetchFeeds";
import { summarizeFeeds } from "../lib/realtime/summarize";

async function main() {
  const [agencyId] = process.argv.slice(2);
  if (!agencyId) throw new Error("Usage: npm run feed:sample -- <agencyId>");
  const agency = getAgency(agencyId);
  if (!agency.realtime) throw new Error(`${agency.name} has no realtime feeds configured`);
  const outDir = path.join("tests/fixtures/realtime", agency.id);
  const options = { agencyName: agency.name };

  const [positionBytes, tripUpdateBytes] = await Promise.all([
    fetchFeedBytes(agency.realtime, "positions", options),
    fetchFeedBytes(agency.realtime, "tripUpdates", options),
  ]);

  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "positions.pb"), positionBytes);
  await writeFile(path.join(outDir, "tripupdates.pb"), tripUpdateBytes);
  console.log(`Saved positions.pb (${positionBytes.length} B) and tripupdates.pb (${tripUpdateBytes.length} B) to ${outDir}`);

  console.log(JSON.stringify(summarizeFeeds(decodeFeed(positionBytes), decodeFeed(tripUpdateBytes)), null, 2));
}

main().catch((err) => {
  // Error messages from fetchFeeds never contain the request URL or key.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
