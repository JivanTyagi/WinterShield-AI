import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { searchLocations } from "../backend/src/services/geocoding.service.js";
import { getDrivingRoute } from "../backend/src/services/routing.service.js";
import { getWeatherForecast } from "../backend/src/services/weather.service.js";
import { getAirQualityForecast } from "../backend/src/services/airQuality.service.js";

const start = { latitude: 29, longitude: 77 };
const end = { latitude: 30, longitude: 76 };
const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("ORS_API_KEY", "test-only");
  vi.stubEnv("ORS_BASE_URL", "https://api.heigit.org/openrouteservice/v2");
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("geocoding filters to India and normalizes state", async () => {
  const place = { ...start, id: 1, name: "Panipat", country: "India", timezone: "Asia/Kolkata" };
  mockFetch.mockResolvedValue(Response.json({
    results: [{ ...place, admin1: "Haryana", country_code: "IN" }],
  }));
  expect(await searchLocations(" Panipat ")).toEqual([{ ...place, state: "Haryana" }]);
  const [url] = mockFetch.mock.calls[0];
  expect(Object.fromEntries(url.searchParams)).toEqual({
    name: "Panipat", count: "5", language: "en", countryCode: "IN", format: "json",
  });
});

test("an empty geocoding response with timing metadata means no matches", async () => {
  mockFetch.mockResolvedValue(Response.json({ generationtime_ms: 1 }));
  expect(await searchLocations("unknown")).toEqual([]);
});

test("invalid coordinates fail before any network request", async () => {
  await expect(getDrivingRoute(start, { ...end, longitude: -181 })).rejects.toThrow();
  await expect(getWeatherForecast([{ ...start, latitude: 91 }])).rejects.toThrow();
  await expect(getAirQualityForecast([])).rejects.toThrow();
  expect(mockFetch).not.toHaveBeenCalled();
});

function routeResponse() {
  return {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      geometry: { type: "LineString", coordinates: [[77, 29], [76.8, 29.4], [76, 30]] },
      properties: { summary: { distance: 150000, duration: 8000 } },
    }],
  };
}

test("routing posts longitude first and keeps provider geometry and units", async () => {
  const data = routeResponse();
  mockFetch.mockResolvedValue(Response.json(data));
  expect(await getDrivingRoute(start, end)).toEqual({
    geometry: data.features[0].geometry, distanceMeters: 150000, durationSeconds: 8000,
  });
  const [url, options] = mockFetch.mock.calls[0];
  expect(url).toBe("https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson");
  expect(options.method).toBe("POST");
  expect(options.headers.Authorization === "test-only").toBe(true);
  expect(JSON.parse(options.body).coordinates).toEqual([[77, 29], [76, 30]]);
});

test("routing requires a key and refuses untrusted endpoints", async () => {
  vi.stubEnv("ORS_API_KEY", "");
  await expect(getDrivingRoute(start, end)).rejects.toThrow("ORS_API_KEY");
  vi.stubEnv("ORS_API_KEY", "test-only");
  vi.stubEnv("ORS_BASE_URL", "https://example.invalid");
  await expect(getDrivingRoute(start, end)).rejects.toThrow("ORS_BASE_URL");
  expect(mockFetch).not.toHaveBeenCalled();
});

test.each(["distance", "duration", "geometry", "coordinates"])("rejects invalid route %s", async field => {
  const data = routeResponse();
  const feature = data.features[0];
  if (field === "geometry") feature.geometry.type = "Point";
  else if (field === "coordinates") feature.geometry.coordinates = [[77, 29]];
  else feature.properties.summary[field] = 0;
  mockFetch.mockResolvedValue(Response.json(data));
  await expect(getDrivingRoute(start, end)).rejects.toThrow("schema");
});

function forecast(units) {
  const hourly = { time: Array.from({ length: 72 }, (_, i) => 1767225600 + 3600 * i) };
  for (const name of Object.keys(units)) hourly[name] = Array(72).fill(10);
  return { ...start, utc_offset_seconds: 0, hourly_units: { time: "unixtime", ...units }, hourly };
}

const weatherUnits = {
  visibility: "m", temperature_2m: "°C", relative_humidity_2m: "%",
  weather_code: "wmo code", precipitation: "mm", wind_speed_10m: "km/h",
};

test("batch weather preserves null, zero and absent visibility", async () => {
  const first = forecast(weatherUnits);
  first.hourly.visibility[0] = null;
  first.hourly.visibility[1] = 0;
  const second = forecast(weatherUnits);
  delete second.hourly.visibility;
  delete second.hourly_units.visibility;
  mockFetch.mockResolvedValue(Response.json([first, second]));
  const results = await getWeatherForecast([start, end]);
  expect(results[0].hourly[0].timeUtc).toBe("2026-01-01T00:00:00.000Z");
  expect(results[0].hourly.slice(0, 3).map(h => h.visibilityMeters)).toEqual([null, 0, 10]);
  expect(results[1].location).toEqual(end);
  expect(results[1].hourly[0].visibilityMeters).toBeNull();
  const [url] = mockFetch.mock.calls[0];
  expect(Object.fromEntries(url.searchParams)).toEqual({
    latitude: "29,30", longitude: "77,76", hourly: Object.keys(weatherUnits).join(","),
    timezone: "GMT", timeformat: "unixtime", forecast_days: "3",
  });
});

test.each(["timestamp", "unit", "length", "offset"])("rejects incorrect forecast %s", async field => {
  const data = forecast(weatherUnits);
  if (field === "timestamp") data.hourly.time[1] = data.hourly.time[0];
  if (field === "unit") data.hourly_units.visibility = "km";
  if (field === "length") data.hourly.temperature_2m.pop();
  if (field === "offset") data.utc_offset_seconds = 19800;
  mockFetch.mockResolvedValue(Response.json(data));
  await expect(getWeatherForecast([start])).rejects.toThrow("schema");
});

test("single-location air quality uses US AQI and preserves missing PM10", async () => {
  const data = forecast({ pm2_5: "μg/m³", pm10: "μg/m³", us_aqi: "USAQI" });
  data.hourly.pm10[0] = null;
  data.hourly.us_aqi[0] = 45;
  mockFetch.mockResolvedValue(Response.json(data));
  const [result] = await getAirQualityForecast([start]);
  expect(result.hourly[0]).toEqual({
    timeUtc: "2026-01-01T00:00:00.000Z", pm25MicrogramsPerM3: 10,
    pm10MicrogramsPerM3: null, usAqi: 45,
  });
});

test("rejects missing locations and mismatched forecast days in a batch", async () => {
  const first = forecast(weatherUnits);
  const second = forecast(weatherUnits);
  second.hourly.time = second.hourly.time.map(time => time + 86400);
  mockFetch.mockResolvedValueOnce(Response.json([first]))
    .mockResolvedValueOnce(Response.json([first, second]));
  await expect(getWeatherForecast([start, end])).rejects.toThrow("schema");
  await expect(getWeatherForecast([start, end])).rejects.toThrow("UTC time ranges");
});

test("weather keeps each forecast variable in its correct field", async () => {
  const data = forecast(weatherUnits);
  data.hourly.visibility[0] = 250;
  data.hourly.temperature_2m[0] = -2;
  data.hourly.relative_humidity_2m[0] = 95;
  data.hourly.weather_code[0] = 45;
  data.hourly.precipitation[0] = 0;
  data.hourly.wind_speed_10m[0] = 7;
  mockFetch.mockResolvedValue(Response.json(data));

  const [result] = await getWeatherForecast([start]);
  expect(result.hourly[0]).toEqual({
    timeUtc: "2026-01-01T00:00:00.000Z",
    visibilityMeters: 250,
    temperatureC: -2,
    relativeHumidityPercent: 95,
    weatherCode: 45,
    precipitationMm: 0,
    windSpeedKmh: 7,
  });
});

test("a null visibility series preserves all 72 hours with unknown visibility", async () => {
  const data = forecast(weatherUnits);
  data.hourly.visibility = null;
  mockFetch.mockResolvedValue(Response.json(data));
  const [result] = await getWeatherForecast([start]);
  expect(result.hourly.map(hour => hour.visibilityMeters)).toEqual(Array(72).fill(null));
});

test("a negative visibility value is rejected", async () => {
  const data = forecast(weatherUnits);
  data.hourly.visibility[0] = -1;
  mockFetch.mockResolvedValue(Response.json(data));
  await expect(getWeatherForecast([start])).rejects.toThrow("schema");
});

test("air quality rejects an incompatible AQI scale", async () => {
  const data = forecast({ pm2_5: "μg/m³", pm10: "μg/m³", us_aqi: "European AQI" });
  mockFetch.mockResolvedValue(Response.json(data));
  await expect(getAirQualityForecast([start])).rejects.toThrow("schema");
});
