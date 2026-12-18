import { expect, test, vi } from "vitest";
import { createMemoryCache } from "../backend/src/repositories/memoryCache.repository.js";
import { createMemoryTrips } from "../backend/src/repositories/memoryTrip.repository.js";
import { createCachedProviders } from "../backend/src/services/cachedProviders.js";
import { storageConfig } from "../backend/src/config/storage.js";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";
import { input, now, options } from "../backend/scripts/fixtures/journey.js";

const config = storageConfig({});
const points = [input.origin, input.destination];

test("the trip repository isolates saved reports and expires after 60 minutes", async () => {
  let time = now;
  const trips = createMemoryTrips({ clock: () => time });
  const report = { tripId: "a", route: { distanceMeters: 500 } };
  const saved = await trips.save(report);
  report.route.distanceMeters = 20;
  time += 3599;
  const snapshot = await trips.findById("a");
  expect(snapshot.report.route.distanceMeters).toBe(500);
  expect(snapshot.expiresAt).toBe(saved.expiresAt);
  snapshot.report.route.distanceMeters = 3;
  expect((await trips.findById("a")).report.route.distanceMeters).toBe(500);
  time++;
  expect(await trips.findById("a")).toBeNull();
});

test("trip count is bounded and a deleted trip cannot be retrieved", async () => {
  const trips = createMemoryTrips({ maxEntries: 1 });
  await trips.save({ tripId: "a" });
  await trips.save({ tripId: "b" });
  expect(await trips.findById("a")).toBeNull();
  expect(await trips.delete("b")).toBe(true);
  expect(await trips.findById("b")).toBeNull();
});

test("cache evicts least recently read entries without extending their expiry", async () => {
  let time = 0;
  const cache = createMemoryCache({ maxEntries: 2, clock: () => time });
  await cache.set("a", 0, 10);
  await cache.set("b", 2, 10);
  time = 9;
  expect(await cache.get("a")).toBe(0);
  await cache.set("c", 3, 10);
  expect(await cache.get("b")).toBeNull();
  time = 10;
  expect(await cache.get("a")).toBeNull();
  await cache.delete("c");
  expect(await cache.get("c")).toBeNull();
});

test("the cache removes expired entries before evicting a valid one", async () => {
  let time = 0;
  const cache = createMemoryCache({ maxEntries: 2, clock: () => time });
  await cache.set("a", 1, 50);
  await cache.set("b", 2, 10);
  time = 11;
  await cache.set("c", 3, 10);
  expect(await cache.get("a")).toBe(1);
  expect(await cache.get("b")).toBeNull();
});

test("concurrent identical searches share one provider call and release failures", async () => {
  const geocode = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
  const providers = createCachedProviders({ geocode, config });
  const search = () => providers.geocode("Panipat");
  const failed = await Promise.allSettled([search(), search()]);
  expect(failed.map(result => result.status)).toEqual(["rejected", "rejected"]);
  expect(geocode).toHaveBeenCalledTimes(1);
  const [first, second] = await Promise.all([search(), search()]);
  expect(first.metadata.cacheStatus).toBe("miss");
  expect(second.metadata.cacheStatus).toBe("shared");
  expect((await providers.geocode(" PANIPAT ")).metadata.cacheStatus).toBe("hit");
  expect(geocode).toHaveBeenCalledTimes(2);
  await providers.geocode("Panipat", 3);
  expect(geocode).toHaveBeenCalledTimes(3);
});

test("key separates exact coordinate order, precision, provider and UTC day", async () => {
  let time = now + 86399;
  const weather = vi.fn(options.weather);
  const airQuality = vi.fn(options.airQuality);
  const providers = createCachedProviders({ config, weather, airQuality, clock: () => time });
  await providers.weather(points);
  await providers.weather(points.toReversed());
  await providers.weather([{ ...input.origin, latitude: input.origin.latitude + 1e-9 }, input.destination]);
  await providers.airQuality(points);
  time++;
  await providers.weather(points);
  expect(weather).toHaveBeenCalledTimes(4);
  expect(airQuality).toHaveBeenCalledTimes(1);
});

test("cached forecasts retain the original retrieval time throughout the report", async () => {
  let time = now;
  const weather = vi.fn(options.weather);
  const routing = vi.fn(options.routing);
  const clock = () => time;
  const providers = createCachedProviders({ ...options, weather, routing, clock, config });
  const analyze = () => analyzeJourney(input, { ...providers, clock });
  const first = await analyze();
  time += 899;
  const hit = await analyze();
  expect(hit.generatedAt).not.toBe(first.generatedAt);
  expect(hit.dataSources.weather).toEqual({ ...first.dataSources.weather, cacheStatus: "hit" });
  expect(hit.dataSources.airQuality.cacheStatus).toBe("hit");
  expect(hit.selectedWindow.checkpointForecasts[0].source.retrievedAt).toBe(first.dataSources.weather.fetchedAt);
  expect(routing).toHaveBeenCalledTimes(2);
  expect(weather).toHaveBeenCalledTimes(1);
  time++;
  const refreshed = await analyze();
  expect(refreshed.dataSources.weather.cacheStatus).toBe("miss");
  expect(weather).toHaveBeenCalledTimes(2);
});

test("route reuse requires explicit opt-in and respects direction", async () => {
  const routing = vi.fn(options.routing);
  const enabled = storageConfig({ ROUTE_CACHE_ENABLED: "true" });
  const providers = createCachedProviders({ routing, config: enabled });
  await providers.routing(...points);
  expect((await providers.routing(...points)).metadata.cacheStatus).toBe("hit");
  await providers.routing(input.destination, input.origin);
  expect(routing).toHaveBeenCalledTimes(2);
});

test("incomplete forecast data stays usable but never enters the cache", async () => {
  const incomplete = await options.weather(points);
  incomplete[0].hourly[3].visibilityMeters = null;
  const weather = vi.fn(options.weather).mockResolvedValueOnce(incomplete);
  const providers = createCachedProviders({ weather, config });
  const first = await providers.weather(points);
  expect(first.metadata.cacheStatus).toBe("bypass");
  expect(first.value[0].hourly[3].visibilityMeters).toBeNull();
  expect((await providers.weather(points)).metadata.cacheStatus).toBe("miss");
  expect(weather).toHaveBeenCalledTimes(2);
});

test("engine still produces a complete report when cache reads and writes fail", async () => {
  const unavailable = async () => { throw new Error("storage unavailable"); };
  const cache = { get: unavailable, set: unavailable };
  const providers = createCachedProviders({ ...options, cache, config });
  const report = await analyzeJourney(input, { ...providers, clock: options.clock });
  expect(report.dataStatus.visibility).toBe("complete");
  expect(report.dataSources.weather.cacheStatus).toBe("bypass");
  expect(report.dataSources.weather.expiresAt).toBeNull();
});

test("concurrent callers share one asynchronous storage lookup", async () => {
  const cache = { get: vi.fn(async () => null), set: vi.fn() };
  const providers = createCachedProviders({ cache, config, geocode: async () => [] });
  await Promise.all([providers.geocode("Panipat"), providers.geocode("Panipat")]);
  expect(cache.get).toHaveBeenCalledTimes(1);
  expect(cache.set).toHaveBeenCalledTimes(1);
});

test("zero cache TTL disables storage and invalid settings are rejected", async () => {
  const disabled = storageConfig({ GEOCODING_CACHE_TTL_SECONDS: "0" });
  const geocode = vi.fn(async () => []);
  const providers = createCachedProviders({ config: disabled, geocode });
  await providers.geocode("Panipat");
  await providers.geocode("Panipat");
  expect(geocode).toHaveBeenCalledTimes(2);
  expect(() => storageConfig({ TRIP_TTL_SECONDS: "0" })).toThrow();
  expect(() => storageConfig({ CACHE_MAX_ENTRIES: "-1" })).toThrow();
});
