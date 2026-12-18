import { z } from "zod";
import { location } from "../schemas/location.schema.js";
import { fetchJson } from "../utils/http.js";

export const forecastDays = 3;
const hours = forecastDays * 24;
// Three GMT calendar days start at midnight. Reject milliseconds and gaps.
const hourlyTimes = z.array(z.int().positive()).length(hours).refine(times => {
  const first = times[0];
  if (first % 86400 !== 0 || first >= 10_000_000_000) return false;
  return times.every((time, index) => time === first + index * 3600);
});

function forecastSchema(units) {
  const hourly = { time: hourlyTimes };
  const hourlyUnits = { time: z.literal("unixtime") };

  for (const [field, unit] of Object.entries(units)) {
    if (field === "visibility") {
      hourly[field] = z.array(z.number().nonnegative().nullable()).length(hours).nullish();
      hourlyUnits[field] = z.literal(unit).optional();
    } else {
      hourly[field] = z.array(z.number().nullable()).length(hours);
      hourlyUnits[field] = z.literal(unit);
    }
  }

  return location.extend({
    location_id: z.int().nonnegative().optional(),
    utc_offset_seconds: z.literal(0),
    hourly: z.object(hourly),
    hourly_units: z.object(hourlyUnits),
  }).refine(data => !data.hourly.visibility || data.hourly_units.visibility === "m");
}

export async function fetchForecast(endpoint, locations, units, normalizeHour) {
  const points = z.array(location).min(1).parse(locations);
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    latitude: points.map(point => point.latitude).join(","),
    longitude: points.map(point => point.longitude).join(","),
    hourly: Object.keys(units).join(","),
    timezone: "GMT",
    timeformat: "unixtime",
    forecast_days: forecastDays,
  });

  // Open-Meteo returns an object for one point and an array for a batch.
  const schema = forecastSchema(units);
  const response = points.length === 1 ? schema : z.array(schema).length(points.length);
  const data = await fetchJson(url, response);
  const forecasts = Array.isArray(data) ? data : [data];
  // Open-Meteo may omit ID zero. Older ID-free responses use request order.
  if (forecasts.some(item => item.location_id !== undefined)) {
    forecasts.sort((a, b) => (a.location_id ?? 0) - (b.location_id ?? 0));
    if (forecasts.some((item, i) => (item.location_id ?? 0) !== i)) {
      throw new Error("Unexpected forecast location IDs");
    }
  }
  const firstHour = forecasts[0].hourly.time[0];
  if (forecasts.some(item => item.hourly.time[0] !== firstHour)) {
    throw new Error("Forecast locations have different UTC time ranges");
  }

  return forecasts.map(({ latitude, longitude, hourly }, index) => ({
    location: points[index],
    gridPoint: { latitude, longitude },
    hourly: hourly.time.map((seconds, i) => ({
      timeUtc: new Date(seconds * 1000).toISOString(),
      ...normalizeHour(hourly, i),
    })),
  }));
}
