import { expect, test, vi } from "vitest";
import { now, options } from "../../backend/scripts/fixtures/journey.js";
import { normalizeForecast } from "../../backend/src/engine/forecastAdapter.js";
import { alignWeather, alignAirQuality } from "../../backend/src/engine/timeAlignment.js";
import { summarizeVisibility } from "../../backend/src/engine/concernEngine.js";
import { getWeatherForecast } from "../../backend/src/services/weather.service.js";

const points = [0, 100, 400].map((distanceFromOriginMeters, i) => ({
  distanceFromOriginMeters, checkpointId: "cp-" + i, latitude: 29, longitude: 76 + i * 0.01,
}));
const source = { provider: "Fixture", retrievedAt: "2026-12-20T00:00:00Z" };

test("batch IDs restore order even when grid cells are identical and zero ID is absent", async () => {
  const units = { visibility: "m", temperature_2m: "°C", relative_humidity_2m: "%",
    weather_code: "wmo code", precipitation: "mm", wind_speed_10m: "km/h" };
  const hourly = { time: Array.from({ length: 72 }, (_, i) => now + 3600 * i) };
  for (const key of Object.keys(units)) hourly[key] = Array(72).fill(0);
  const first = { latitude: 29.01, longitude: 76, utc_offset_seconds: 0, hourly,
    hourly_units: { time: "unixtime", ...units } };
  const second = { ...first, location_id: 1, hourly: { ...hourly, visibility: Array(72).fill(500) } };
  const mock = vi.fn().mockResolvedValueOnce(Response.json([second, first]))
    .mockResolvedValueOnce(Response.json([second, second]));
  vi.stubGlobal("fetch", mock);
  try {
    const pair = points.slice(0, 2);
    const data = normalizeForecast(await getWeatherForecast(pair), pair, "weather", source);
    expect(data.get("cp-0").hours[0].visibilityMeters).toBe(0);
    expect(data.get("cp-1").hours[0].visibilityMeters).toBe(500);
    await expect(getWeatherForecast(pair)).rejects.toThrow("location IDs");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("adapter rejects shuffled request locations and unsorted timestamps", async () => {
  const batch = await options.weather(points);
  expect(() => normalizeForecast(batch, points.toReversed(), "weather", source)).toThrow();
  batch[0].hourly.reverse();
  expect(() => normalizeForecast(batch, points, "weather", source)).toThrow();
});

const series = { source, hours: [500, 0, null, 400].map((visibilityMeters, i) => ({
  visibilityMeters, timestamp: now + i * 3600, temperatureCelsius: i, usAqi: i,
})) };

test("exact values preserve zero and source metadata", () => {
  expect(alignWeather(series, now + 3600)).toMatchObject({
    visibilityMeters: 0, dataStatus: "available", alignmentMethod: "exact", source,
  });
  expect(alignWeather(series, now + 10800).visibilityMeters).toBe(400);
});

test("between hours uses the lower visibility but nearest context and regional AQI", () => {
  const result = alignWeather(series, now + 60);
  expect(result.visibilityMeters).toBe(0);
  expect(result.weatherContext.temperatureCelsius).toBe(0);
  expect(result.previousForecastTimestamp).toBe("2026-12-20T00:00:00.000Z");
  expect(result.nextForecastTimestamp).toBe("2026-12-20T01:00:00.000Z");
  expect(alignAirQuality(series, now + 3000).usAqi).toBe(1);
});

test.each([3601, 7200, 7201])("missing exact or adjacent visibility at %i stays unknown", offset => {
  expect(alignWeather(series, now + offset)).toMatchObject({ visibilityMeters: null, dataStatus: "unknown" });
});

test("outside timestamps and gaps never extrapolate", () => {
  expect(alignWeather(series, now - 1).dataStatus).toBe("unavailable");
  expect(alignAirQuality(series, now + 10801).usAqi).toBeNull();
  const gap = { hours: [series.hours[0], series.hours[3]] };
  expect(alignWeather(gap, now + 500)).toMatchObject({ alignmentMethod: "gap", visibilityMeters: null });
});

function summary(values) {
  return summarizeVisibility(points, points.map((point, i) => ({ ...point, visibilityMeters: values[i] })));
}

test("trapezoids weight unequal intervals by road distance", () => {
  expect(summary([0, 200, 400])).toMatchObject({
    minimumVisibilityMeters: 0, worstVisibilityCheckpointId: "cp-0",
    distanceWeightedAverageVisibilityMeters: 250, coveragePercent: 100,
  });
});

test("partial coverage never bridges a missing sample", () => {
  expect(summary([0, null, 100])).toMatchObject({
    knownCheckpointCount: 2, distanceWeightedAverageVisibilityMeters: null, completenessStatus: "partial",
  });
  expect(summary([100, 200, null]).distanceWeightedAverageVisibilityMeters).toBe(150);
});

test("all missing data yields null metrics", () => {
  expect(summary([null, null, null])).toMatchObject({
    coveragePercent: 0, minimumVisibilityMeters: null, worstVisibilityCheckpointId: null,
    distanceWeightedAverageVisibilityMeters: null, completenessStatus: "unavailable",
  });
});
