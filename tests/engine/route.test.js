import { expect, test } from "vitest";
import { route, input, now } from "../../backend/scripts/fixtures/journey.js";
import { degreesToRadians, validateCoordinate, haversineDistanceMeters,
  calculateCumulativeDistances, interpolateCoordinate } from "../../backend/src/engine/geoUtils.js";
import { sampleRoute } from "../../backend/src/engine/routeSampler.js";
import { calculateOffsets, iso } from "../../backend/src/engine/etaCalculator.js";
import { validateJourney } from "../../backend/src/schemas/journey.schema.js";

test("one equatorial degree spans about 111195 meters", () => {
  expect(degreesToRadians(180)).toBeCloseTo(Math.PI);
  expect(haversineDistanceMeters([0, 0], [1, 0])).toBeCloseTo(111195, 0);
  expect(haversineDistanceMeters([2, 3], [2, 3])).toBe(0);
  expect(calculateCumulativeDistances([[2, 3], [2, 3], [3, 3]])[1]).toBe(0);
});

test.each([[181, 20], [40, -91], [NaN, 0], [0, Infinity], ["76", 29]])(
  "rejects invalid longitude or latitude %s %s", (x, y) => {
    expect(() => validateCoordinate([x, y])).toThrow();
  }
);

test("interpolation stays within the segment", () => {
  expect(interpolateCoordinate([0, 0], [2, 4], 0.25)).toEqual([0.5, 1]);
  expect(() => interpolateCoordinate([0, 0], [1, 2], 1.1)).toThrow();
});

test("samples the bend on the actual polyline and keeps provider distances", () => {
  const original = structuredClone(route);
  const { checkpoints } = sampleRoute(route);
  expect(checkpoints.map(p => p.distanceFromOriginMeters)).toEqual([0, 25000, 50000]);
  expect(checkpoints[1].longitude).toBe(76);
  expect(checkpoints[1].latitude).toBeGreaterThan(29.2);
  expect(checkpoints[1].latitude).toBeLessThan(29.25);
  expect(checkpoints[2].geometryDistanceMeters).not.toBe(50000);
  expect(sampleRoute(route).checkpoints).toEqual(checkpoints);
  expect(route).toEqual(original);
});

test.each([[100, 2], [500000, 12]])("samples %i meters including duplicate end vertices", (distanceMeters, count) => {
  const [a, b, c] = route.geometry.coordinates;
  const geometry = { type: "LineString", coordinates: [a, a, b, b, c, c] };
  const { checkpoints } = sampleRoute({ ...route, geometry, distanceMeters });
  expect(checkpoints).toHaveLength(count);
  expect(checkpoints[0].coordinates).toEqual(a);
  expect(checkpoints.at(-1).coordinates).toEqual(c);
  expect(new Set(checkpoints.map(p => p.checkpointId)).size).toBe(count);
  checkpoints.forEach((p, i) => expect(p.routeProgress).toBe(i / (count - 1)));
});

test.each([null, { type: "Point" }, { type: "LineString", coordinates: [[1, 1]] },
  { type: "LineString", coordinates: [[1, 1], [1, 1]] }])("rejects invalid road geometry %j", geometry => {
  expect(() => sampleRoute({ ...route, geometry })).toThrow(expect.objectContaining({ code: "INVALID_ROUTE_GEOMETRY" }));
});

test("provider timing is monotonic across midnight and exact at endpoints", () => {
  const { checkpoints, etaEstimationMethod } = calculateOffsets(route, sampleRoute(route));
  expect(etaEstimationMethod).toBe("provider-duration-based");
  const offsets = checkpoints.map(p => p.offsetSeconds);
  expect(offsets[0]).toBe(0);
  expect(offsets[1]).toBeGreaterThan(2700);
  expect(offsets[1]).toBeLessThan(3600);
  expect(offsets[2]).toBe(5400);
  expect(iso(now + 23 * 3600 + offsets[2])).toBe("2026-12-21T00:30:00.000Z");
});

test("missing or incomplete step data uses distance progress", () => {
  for (const steps of [undefined, [route.steps[0]], [{ way_points: [0, 2], duration: 50 }]]) {
    const result = calculateOffsets({ ...route, steps }, sampleRoute(route));
    expect(result.etaEstimationMethod).toBe("distance-proportional");
    expect(result.checkpoints.map(p => p.offsetSeconds)).toEqual([0, 2700, 5400]);
  }
});

test("validates a timezone offset and the exact 48 hour limit", () => {
  const journey = validateJourney({ ...input, requestedDeparture: "2026-12-22T05:30:00+05:30" }, now);
  expect(journey.requestedDeparture).toBe(now + 48 * 3600);
});

test.each([{ requestedDeparture: now - 1 }, { requestedDeparture: now + 48 * 3600 + 1 },
  { requestedDeparture: "2026-12-20T12:00" }, { travelMode: "bike" }, { flexibilityHours: 3 },
  { flexibilityHours: 1.5 }, { destination: input.origin }, { origin: { ...input.origin, latitude: 95 } }])(
  "rejects invalid input %j", changes => {
    expect(() => validateJourney({ ...input, ...changes }, now)).toThrow(
      expect.objectContaining({ code: "INVALID_JOURNEY_INPUT" }));
  }
);
