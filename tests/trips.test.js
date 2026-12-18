import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../backend/src/app.js";
import { createMemoryTrips } from "../backend/src/repositories/memoryTrip.repository.js";
import { storageConfig } from "../backend/src/config/storage.js";
import { ProviderError } from "../backend/src/utils/http.js";
import { input, now, options, route } from "../backend/scripts/fixtures/journey.js";

const body = {
  origin: { ...input.origin, country: "India" },
  destination: { ...input.destination, country: "India" },
  departureTime: "2026-12-20T08:30:00+05:30",
  flexibilityHours: 2,
  travelMode: "car",
};
let server, url, time, trips, routing, weather, airQuality;

beforeEach(async () => {
  time = now;
  const clock = () => time;
  trips = createMemoryTrips({ clock });
  routing = vi.fn(options.routing);
  weather = vi.fn(options.weather);
  airQuality = vi.fn(options.airQuality);
  const app = createApp({ trips, clock, routing, weather, airQuality, config: storageConfig({}) });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/api/trips";
});

afterEach(() => {
  server.close();
});

async function request(path, status, init) {
  const response = await fetch(url + path, init);
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const json = await response.json();
  expect(json.success).toBe(status === 200);
  if (!json.success) expect(json.error.requestId).toBe(response.headers.get("x-request-id"));
  return json;
}

function analyze(changes = {}, status = 200) {
  return request("/analyze", status, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, ...changes }),
  });
}

test("analysis returns and stores the engine report with UTC times and a random ID", async () => {
  const { data, meta } = await analyze({
    origin: { ...body.origin, address: "unused private field", contactName: "unused private field" },
  });
  expect(data.tripId).toMatch(/^[a-f0-9-]{36}$/);
  expect(data.requestedDeparture).toBe("2026-12-20T03:00:00.000Z");
  expect(data.generatedAt).toBe("2026-12-20T00:00:00.000Z");
  expect(data.route.geometry).toEqual(route.geometry);
  expect(data.checkpoints).toHaveLength(3);
  expect(data.departureAlternatives).toHaveLength(5);
  expect(data.selectedWindow.coveragePercent).toBe(100);
  expect(data.dataStatus.visibility).toBe("complete");
  expect(data.preferredWindow).not.toBeNull();
  expect(data.dataSources.weather.cacheStatus).toBe("miss");
  expect(meta.isSnapshot).toBe(false);
  expect(meta.expiresAt).toBe("2026-12-20T01:00:00.000Z");
  const saved = await trips.findById(data.tripId);
  expect(saved.report).toEqual(data);
  expect(JSON.stringify(saved)).not.toContain("unused private field");
});

test("retrieval after forecast cache expiry returns the original report without new calls", async () => {
  const first = await analyze();
  time += 1200;
  const saved = await request("/" + first.data.tripId, 200);
  expect(saved.data).toEqual(first.data);
  expect(saved.meta).toEqual({ isSnapshot: true, refreshed: false, expiresAt: first.meta.expiresAt });
  for (const provider of [routing, weather, airQuality]) expect(provider).toHaveBeenCalledTimes(1);
});

test("fresh analyses get different IDs but reuse valid forecasts", async () => {
  const first = await analyze();
  time += 60;
  const second = await analyze({ flexibilityHours: 0 });
  expect(second.data.tripId).not.toBe(first.data.tripId);
  expect(second.data.departureAlternatives).toHaveLength(1);
  expect(second.data.dataSources.weather.cacheStatus).toBe("hit");
  expect(second.data.dataSources.weather.fetchedAt).toBe(first.data.dataSources.weather.fetchedAt);
  expect(weather).toHaveBeenCalledTimes(1);
  expect(airQuality).toHaveBeenCalledTimes(1);
});

test.each([
  { origin: body.destination },
  { origin: { ...body.origin, latitude: 100 } },
  { destination: { ...body.destination, longitude: -190 } },
  { origin: { ...body.origin, country: "Nepal" } },
  { departureTime: "tomorrow" },
  { departureTime: "2026-12-20T03:00:00" },
  { departureTime: "2026-12-19T23:59:59Z" },
  { departureTime: "2026-12-22T00:00:01Z" },
  { flexibilityHours: 3 },
  { travelMode: "walk" },
  { tripId: "client-selected" },
])("rejects invalid input %j before routing", async changes => {
  const result = await analyze(changes, 400);
  expect(result.error.code).toBe("INVALID_JOURNEY_INPUT");
  expect(routing).not.toHaveBeenCalled();
});

test.each([{ durationSeconds: 28801 }, { distanceMeters: 500001 }])("route limit %j stops forecasts", async change => {
  routing.mockResolvedValue({ ...route, ...change });
  expect((await analyze({}, 400)).error.code).toBe("ROUTE_LIMIT_EXCEEDED");
  expect(weather).not.toHaveBeenCalled();
  expect(airQuality).not.toHaveBeenCalled();
});

test.each([
  ["PROVIDER_ERROR", 502, "ROUTE_UNAVAILABLE"],
  ["INVALID_RESPONSE", 502, "INVALID_ROUTE_GEOMETRY"],
  ["PROVIDER_TIMEOUT", 504, "PROVIDER_TIMEOUT"],
])("routing error %s has a safe response", async (code, status, expected) => {
  routing.mockRejectedValue(new ProviderError("private details", false, code));
  const result = await analyze({}, status);
  expect(result.error.code).toBe(expected);
  expect(JSON.stringify(result)).not.toContain("private details");
  expect(weather).not.toHaveBeenCalled();
});

test("weather outage returns a usable snapshot without ranking", async () => {
  weather.mockRejectedValue(new ProviderError("private details"));
  const { data } = await analyze();
  expect(data.preferredWindow).toBeNull();
  expect(data.rankedAlternatives).toEqual([]);
  expect(data.dataStatus.weatherCode).toBe("FORECAST_UNAVAILABLE");
  expect(data.selectedWindow.coveragePercent).toBe(0);
  expect(data.dataStatus.airQuality).toBe("available");
  expect(JSON.stringify(data)).not.toContain("private details");
  expect((await request("/" + data.tripId, 200)).data).toEqual(data);
});

test("partial visibility excludes affected windows and retains complete alternatives", async () => {
  weather.mockImplementation(async points => {
    const batch = await options.weather(points);
    batch[0].hourly[3].visibilityMeters = null;
    return batch;
  });
  const { data } = await analyze();
  expect(data.selectedWindow.completenessStatus).toBe("partial");
  expect(data.selectedWindow.eligibleForRanking).toBe(false);
  expect(data.dataStatus.weatherCode).toBe("INCOMPLETE_FORECAST");
  expect(data.rankedAlternatives).toHaveLength(4);
  expect(data.preferredWindow.eligibleForRanking).toBe(true);
});

test("air quality outage keeps all complete visibility windows", async () => {
  airQuality.mockRejectedValue(new Error("private details"));
  const { data } = await analyze();
  expect(data.dataStatus.airQuality).toBe("unavailable");
  expect(data.rankedAlternatives).toHaveLength(5);
  expect(data.selectedWindow.checkpointForecasts[0].airQuality.usAqi).toBeNull();
});

test("unknown and expired IDs give the same 404", async () => {
  const { data } = await analyze();
  time += 3600;
  for (const id of [data.tripId, randomUUID()]) {
    expect((await request("/" + id, 404)).error.code).toBe("TRIP_NOT_FOUND");
  }
});

test("malformed IDs are rejected and no list endpoint exists", async () => {
  expect((await request("/bad-id", 400)).error.code).toBe("INVALID_TRIP_ID");
  await request("", 404);
  expect(routing).not.toHaveBeenCalled();
});

test("a failed save never advertises a retrievable snapshot", async () => {
  trips.save = vi.fn().mockRejectedValue(new Error("private details"));
  const result = await analyze({}, 500);
  expect(result.error.code).toBe("INTERNAL_ERROR");
  expect(JSON.stringify(result)).not.toContain("private details");
});
