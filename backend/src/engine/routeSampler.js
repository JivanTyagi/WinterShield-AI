import { validateRoute } from "../schemas/journey.schema.js";
import { calculateCumulativeDistances, interpolateCoordinate } from "./geoUtils.js";
import { JourneyError } from "./errors.js";

export function sampleRoute(route, limits) {
  validateRoute(route, limits);
  const points = route.geometry.coordinates;
  const distances = calculateCumulativeDistances(points);
  const length = distances.at(-1);
  if (!length) throw new JourneyError("INVALID_ROUTE_GEOMETRY", "Route has no measurable length");

  // Eleven intervals leave room for both endpoints in the twelve-point budget.
  const intervals = Math.min(11, Math.ceil(route.distanceMeters / 25000));
  const checkpoints = [];
  let segment = 0;
  for (let i = 0; i <= intervals; i++) {
    const progress = i / intervals;
    const target = progress * length;
    // Advance only forward, skipping duplicate vertices without dividing by zero.
    while (segment < points.length - 2 &&
      (distances[segment + 1] < target || distances[segment + 1] === distances[segment])) {
      segment++;
    }
    const span = distances[segment + 1] - distances[segment];
    let coordinates;
    if (i === 0) coordinates = [...points[0]];
    else if (i === intervals) coordinates = [...points.at(-1)];
    else coordinates = interpolateCoordinate(points[segment], points[segment + 1],
      (target - distances[segment]) / span);

    checkpoints.push({
      checkpointId: "cp-" + i,
      coordinates,
      longitude: coordinates[0],
      latitude: coordinates[1],
      routeProgress: progress,
      distanceFromOriginMeters: progress * route.distanceMeters,
      geometryDistanceMeters: target,
      geometrySegmentIndex: segment,
    });
  }
  return { checkpoints, distances };
}
