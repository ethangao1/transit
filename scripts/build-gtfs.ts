// Usage: npm run gtfs:build [-- <inputDir> <outputDir>]
// Defaults: google_transit -> data/gtfs. Rerun whenever TransLink publishes a new GTFS.
import { buildGtfs } from "./gtfs/build";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

async function main() {
  const [inputDir = "google_transit", outputDir = "data/gtfs"] = process.argv.slice(2);
  const result = await buildGtfs(inputDir, outputDir);

  console.log(`GTFS feed ${result.meta.feedVersion} (${result.meta.feedStartDate}–${result.meta.feedEndDate})`);
  console.log(`Routes: ${result.routeCount}`);
  console.log("  by mode:", result.modeCounts);
  console.log("  by route_type:", result.routeTypeCounts);
  if (result.excludedRouteIds.length > 0) {
    console.log(`  excluded (HandyDART etc.): ${result.excludedRouteIds.join(", ")}`);
  }
  console.log(`Trips: ${result.tripCount} (skipped ${result.skippedTripCount} on excluded routes)`);
  console.log("Outputs:");
  for (const [file, size] of Object.entries(result.outputs)) {
    console.log(`  ${file}  ${formatBytes(size)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
