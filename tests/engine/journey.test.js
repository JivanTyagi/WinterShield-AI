import { expect, test, vi } from "vitest";
import { now, input, route, options } from "../../backend/scripts/fixtures/journey.js";
import { analyzeJourney } from "../../backend/src/engine/journeyOrchestrator.js";
import { optimizeDepartures } from "../../backend/src/engine/departureOptimizer.js";
import { iso } from "../../backend/src/engine/etaCalculator.js";
import { getDrivingRoute } from "../../backend/src/services/routing.service.js";

const checkpoints = [0, 1].map(i => ({
  checkpointId: "cp-" + i, offsetSeconds: i * 3600, distanceFromOriginMeters: i * 10000,
}));

function compare(starts, ends, changes = {}) {
  const weather = new Map();
  for (const [i, values] of [starts, ends].entries()) {
    const hours = values.map((visibilityMeters, index) => ({
      timestamp: now + (index + 1 + i) * 3600, visibilityMeters,
    }));
    weather.set("cp-" + i, { hours });
  }
  return optimizeDepartures({ ...input, now, checkpoints, weather, ...changes });
}

test("ranks by minimum before mean, then deviation and earlier departure", () => {
  const result = compare([20, 30, 20, 30, 20], [50, 30, 50, 30, 90]);
  expect(result.candidates.map(c => c.departureTimestamp)).toEqual([1, 2, 3, 4, 5].map(h => iso(now + h * 3600)));
  expect(result.rankedAlternatives.map(c => c.departureTimestamp)).toEqual([2, 4, 5, 3, 1].map(h => iso(now + h * 3600)));
  expect(result.selectedWindow.departureTimestamp).toBe(iso(input.requestedDeparture));
  expect(result.rankedAlternatives[0].rankingReasons[1]).toMatch(/Earlier departure/);
  expect(result.rankedAlternatives[3].rankingReasons[1]).toMatch(/Closer to the requested/);
});

test("past alternatives are excluded and zero flexibility preserves a single departure", () => {
  expect(compare([], [], { now: input.requestedDeparture }).candidates).toHaveLength(3);
  expect(compare([], [], { flexibilityHours: 0 }).candidates).toHaveLength(1);
});

test("incomplete and out-of-range destination arrivals stay visible but unranked", () => {
  const result = compare([100, 20, null, 500, 900], [null, 10, 20]);
  expect(result.candidates).toHaveLength(5);
  expect(result.rankedAlternatives).toEqual([result.candidates[1]]);
  expect(result.candidates[4].checkpointForecasts[1].dataStatus).toBe("unavailable");
  expect(result.preferredWindow.minimumVisibilityMeters).toBe(10);
});

test("all windows incomplete explains why there is no recommendation", () => {
  const result = compare([], []);
  expect(result.preferredWindow).toBeNull();
  expect(result.comparisonExplanation).toMatch(/No compared window/);
});

test("one route and two forecast batches support five comparisons and a JSON report", async () => {
  const routing = vi.fn(options.routing);
  const weather = vi.fn(options.weather);
  const airQuality = vi.fn(options.airQuality);
  const report = await analyzeJourney(input, { ...options, routing, weather, airQuality });
  expect(routing).toHaveBeenCalledTimes(1);
  expect(weather).toHaveBeenCalledExactlyOnceWith(report.checkpoints);
  expect(airQuality).toHaveBeenCalledExactlyOnceWith(report.checkpoints);
  expect(report.departureAlternatives).toHaveLength(5);
  expect(report.rankedAlternatives).toHaveLength(5);
  expect(report.route.geometry).toEqual(route.geometry);
  expect(report.selectedWindow.departureTimestamp).toBe(iso(input.requestedDeparture));
  expect(report.selectedWindow.estimatedArrivalTimestamp).toBe(iso(input.requestedDeparture + 5400));
  expect(report.preferredWindow.departureTimestamp).toBe(iso(input.requestedDeparture + 3600));
  expect(report.dataSources.weather.retrievedAt).toBe(iso(now));
  expect(JSON.parse(JSON.stringify(report))).toEqual(report);
});

test("invalid input stops before routing", async () => {
  const routing = vi.fn();
  await expect(analyzeJourney({ ...input, travelMode: "walk" }, { ...options, routing }))
    .rejects.toMatchObject({ code: "INVALID_JOURNEY_INPUT" });
  expect(routing).not.toHaveBeenCalled();
});

const fail = async () => { throw new Error("private details"); };

test("routing failure never creates geometry or calls forecasts", async () => {
  const weather = vi.fn();
  await expect(analyzeJourney(input, { ...options, routing: fail, weather }))
    .rejects.toMatchObject({ code: "ROUTE_UNAVAILABLE", message: "Road route unavailable" });
  expect(weather).not.toHaveBeenCalled();
});

test.each([{ distanceMeters: 500001 }, { durationSeconds: 28801 }])("limits apply to actual route %j", changes => {
  const routing = async () => ({ ...route, ...changes });
  return expect(analyzeJourney(input, { ...options, routing })).rejects.toMatchObject({ code: "ROUTE_LIMIT_EXCEEDED" });
});

test("configured scope can be narrower", async () => {
  await expect(analyzeJourney(input, { ...options, limits: { maxDistanceMeters: 49000 } }))
    .rejects.toMatchObject({ code: "ROUTE_LIMIT_EXCEEDED" });
});

test("weather failure gives an incomplete report with air quality and no ranking", async () => {
  const report = await analyzeJourney(input, { ...options, weather: fail });
  expect(report.dataStatus.weatherCode).toBe("FORECAST_UNAVAILABLE");
  expect(report.preferredWindow).toBeNull();
  expect(report.selectedWindow.checkpointForecasts[0].airQuality.usAqi).toBe(70);
  expect(JSON.stringify(report)).not.toContain("private details");
});

test("a missing forecast location gives an explicit incomplete forecast", async () => {
  const report = await analyzeJourney(input, { ...options, weather: async () => [] });
  expect(report.dataStatus.weatherCode).toBe("INCOMPLETE_FORECAST");
  expect(report.rankedAlternatives).toHaveLength(0);
});

test("regional air quality failure never changes visibility ranking", async () => {
  const report = await analyzeJourney(input, { ...options, airQuality: fail });
  expect(report.dataStatus.airQuality).toBe("unavailable");
  expect(report.preferredWindow.departureTimestamp).toBe(iso(input.requestedDeparture + 3600));
  expect(report.selectedWindow.checkpointForecasts[0].airQuality.usAqi).toBeNull();
});

test("routing normalization retains indexed step durations and ignores a zero-length finish", async () => {
  vi.stubEnv("ORS_API_KEY", "fixture");
  vi.stubEnv("ORS_BASE_URL", "");
  const steps = [...route.steps, { way_points: [2, 2], duration: 0 }];
  const response = { type: "FeatureCollection", features: [{
    type: "Feature", geometry: route.geometry,
    properties: { summary: { distance: 50000, duration: 5400 }, segments: [{ steps }] },
  }] };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
  try {
    const report = await analyzeJourney(input, { ...options, routing: getDrivingRoute });
    expect(report.route.etaEstimationMethod).toBe("provider-duration-based");
    expect(report.checkpoints[1].offsetSeconds).toBeGreaterThan(2700);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
