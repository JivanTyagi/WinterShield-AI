import { z } from "zod";
import { latitude, longitude } from "../schemas/location.schema.js";
import { JourneyError } from "./errors.js";

const coordinate = z.tuple([longitude, latitude]);
const earthRadiusMeters = 6371000;

export function validateCoordinate(point) {
  if (!coordinate.safeParse(point).success) {
    throw new JourneyError("INVALID_ROUTE_GEOMETRY", "Expected [longitude, latitude] in degrees");
  }
  return point;
}

export function degreesToRadians(degrees) {
  if (!Number.isFinite(degrees)) throw new RangeError("Expected finite degrees");
  return degrees * Math.PI / 180;
}

export function haversineDistanceMeters(start, end) {
  const [x1, y1] = validateCoordinate(start);
  const [x2, y2] = validateCoordinate(end);
  const lat1 = degreesToRadians(y1);
  const lat2 = degreesToRadians(y2);
  // Haversine gives the squared sine of half the angle between the points.
  const a = Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(degreesToRadians(x2 - x1) / 2) ** 2;
  return 2 * earthRadiusMeters * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function calculateCumulativeDistances(points) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new JourneyError("INVALID_ROUTE_GEOMETRY", "A route needs at least two vertices");
  }
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const length = haversineDistanceMeters(points[i - 1], points[i]);
    distances.push(distances[i - 1] + length);
  }
  return distances;
}

export function interpolateCoordinate(start, end, fraction) {
  const [x1, y1] = validateCoordinate(start);
  const [x2, y2] = validateCoordinate(end);
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new RangeError("Segment fraction must be between 0 and 1");
  }
  // GeoJSON segments are linear. Only interpolate between consecutive vertices.
  return [x1 + fraction * (x2 - x1), y1 + fraction * (y2 - y1)];
}
