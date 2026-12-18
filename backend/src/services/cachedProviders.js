import { nowSeconds, storageConfig } from "../config/storage.js";
import { createMemoryCache } from "../repositories/memoryCache.repository.js";
import { createCacheService } from "./cache.service.js";
import { searchLocations } from "./geocoding.service.js";
import { getDrivingRoute } from "./routing.service.js";
import { getWeatherForecast, weatherUnits } from "./weather.service.js";
import { getAirQualityForecast, airQualityUnits } from "./airQuality.service.js";
import { forecastDays } from "./forecast.js";

function coordinates(points) {
  return points.map(point => [point.longitude, point.latitude]);
}

// Provider services validate the wire format. Only reuse complete hourly data.
function completeForecast(batch, points, fields) {
  return batch.length === points.length && batch.every(({ location, hourly }, index) =>
    location.latitude === points[index].latitude && location.longitude === points[index].longitude &&
    hourly.length === forecastDays * 24 && hourly.every(hour =>
      fields.every(field => Number.isFinite(hour[field]))
    )
  );
}

export function createCachedProviders({
  config = storageConfig(),
  clock = nowSeconds,
  cache = createMemoryCache({ maxEntries: config.cacheLimit, clock }),
  geocode = searchLocations,
  routing = getDrivingRoute,
  weather = getWeatherForecast,
  airQuality = getAirQualityForecast,
} = {}) {
  const load = createCacheService(cache, clock);

  function forecast(points, provider, fetchBatch, ttl, units, fields) {
    // Three calendar days roll over at UTC midnight, even inside a 15 minute TTL.
    const day = Math.floor(clock() / 86400);
    return load({
      provider, ttl,
      parameters: [coordinates(points), Object.keys(units), forecastDays, day, "GMT", "unixtime"],
      fetchData: () => fetchBatch(points),
      complete: batch => completeForecast(batch, points, fields),
    });
  }

  return {
    geocode(query, count = 5) {
      const name = query.trim();
      return load({
        provider: "Open-Meteo Geocoding", ttl: config.geocodingTtl,
        parameters: [name.toLowerCase(), count, "IN", "en", "json"],
        fetchData: () => geocode(name, count),
        complete: matches => matches.length <= count && matches.every(place => place.country === "India"),
      });
    },

    routing(start, end) {
      return load({
        provider: "openrouteservice by HeiGIT / OpenStreetMap contributors", ttl: config.routeTtl,
        parameters: ["v2", "driving-car", "geojson", coordinates([start, end])],
        fetchData: () => routing(start, end),
        complete: route => route.geometry.coordinates.some(([x, y]) =>
          x !== route.geometry.coordinates[0][0] || y !== route.geometry.coordinates[0][1]),
      });
    },

    weather(points) {
      return forecast(points, "Open-Meteo", weather, config.weatherTtl, weatherUnits,
        ["visibilityMeters", "temperatureC", "relativeHumidityPercent", "weatherCode", "precipitationMm", "windSpeedKmh"]);
    },

    airQuality(points) {
      return forecast(points, "Open-Meteo / CAMS", airQuality, config.airQualityTtl, airQualityUnits,
        ["pm25MicrogramsPerM3", "pm10MicrogramsPerM3", "usAqi"]);
    },
  };
}
