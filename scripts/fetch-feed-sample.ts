// Saves a live sample of both TransLink realtime feeds as test fixtures and prints which
// fields they populate. Usage: npm run feed:sample  (reads TRANSLINK_API_KEY from .env)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { decodeFeed, fetchFeedBytes } from "../lib/realtime/fetchFeeds";
import { summarizeFeeds } from "../lib/realtime/summarize";

const OUT_DIR = "tests/fixtures/realtime";

async function main() {
  const [positionBytes, tripUpdateBytes] = await Promise.all([
    fetchFeedBytes("positions"),
    fetchFeedBytes("tripUpdates"),
  ]);

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, "positions.pb"), positionBytes);
  await writeFile(path.join(OUT_DIR, "tripupdates.pb"), tripUpdateBytes);
  console.log(`Saved positions.pb (${positionBytes.length} B) and tripupdates.pb (${tripUpdateBytes.length} B) to ${OUT_DIR}`);

  console.log(JSON.stringify(summarizeFeeds(decodeFeed(positionBytes), decodeFeed(tripUpdateBytes)), null, 2));
}

main().catch((err) => {
  // Error messages from fetchFeeds never contain the request URL or key.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
