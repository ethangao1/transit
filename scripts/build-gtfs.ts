// Usage: npm run gtfs:build [-- <inputDir> <dataDir> <publicDir>]
// Defaults: google_transit -> data/gtfs (server-only) + public/gtfs (served to the browser).
// Rerun whenever TransLink publishes a new GTFS.
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { buildGtfs } from "./gtfs/build";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

async function main() {
  const [inputDir = "google_transit", dataDir = "data/gtfs", publicDir = "public/gtfs"] =
    process.argv.slice(2);
  const result = await buildGtfs({ inputDir, dataDir, publicDir });

  console.log(`GTFS feed ${result.meta.feedVersion} (${result.meta.feedStartDate}–${result.meta.feedEndDate})`);
  console.log(`Routes: ${result.routeCount}`);
  console.log("  by mode:", result.modeCounts);
  console.log("  by route_type:", result.routeTypeCounts);
  if (result.excludedRouteIds.length > 0) {
    console.log(`  excluded (HandyDART etc.): ${result.excludedRouteIds.join(", ")}`);
  }
  console.log(`Trips: ${result.tripCount} (skipped ${result.skippedTripCount} on excluded routes)`);
  console.log(
    `Shapes: ${result.shapeCount} used, ${result.duplicateShapeCount} duplicate geometries merged`,
  );
  console.log(`Route features: ${result.routeFeatureCount}`);
  if (result.routesWithoutShapes.length > 0) {
    console.log(`  routes with no shape: ${result.routesWithoutShapes.join(", ")}`);
  }
  const s = result.schedule;
  console.log(
    `Schedule (SkyTrain, WCE, SeaBus): ${s.tripCount} trips, ${s.stopTimeCount} stop times, ` +
      `${s.stopCount} stops, ${s.serviceCount} services`,
  );
  console.log(
    `  stop distances projected for ${s.projectedTripCount} trips; ${s.computedShapeCount} shapes without ` +
      `usable shape_dist_traveled; ${s.untimedStopTimeCount} untimed stop times dropped`,
  );
  if (s.skippedTrips.length > 0) {
    console.log(`  skipped ${s.skippedTrips.length} trips (no shape or < 2 stops): ${s.skippedTrips.slice(0, 10).join(", ")}`);
  }
  console.log("Outputs:");
  for (const [file, size] of Object.entries(result.outputs)) {
    const gz = file.startsWith(publicDir) ? ` (gzip ${formatBytes(gzipSync(readFileSync(file)).length)})` : "";
    console.log(`  ${file}  ${formatBytes(size)}${gz}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
