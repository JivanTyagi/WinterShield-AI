import { iso } from "./etaCalculator.js";

export function surroundingHours(hours, arrival) {
  // Lower bound finds the first hour at or after arrival.
  let low = 0;
  let high = hours.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (hours[mid].timestamp < arrival) low = mid + 1;
    else high = mid;
  }
  const next = hours[low];
  if (next?.timestamp === arrival) return { previous: next, next, method: "exact" };
  const previous = hours[low - 1];
  let method = "between";
  if (!previous || !next) method = "out-of-range";
  else if (next.timestamp - previous.timestamp !== 3600) method = "gap";
  return { previous, next, method };
}

function align(series, arrival) {
  const { previous, next, method } = surroundingHours(series?.hours ?? [], arrival);
  let nearest = null;
  if (method === "exact" || method === "between") {
    nearest = arrival - previous.timestamp <= next.timestamp - arrival ? previous : next;
  }
  return { previous, next, nearest, method: series ? method : "unavailable" };
}

export function alignWeather(series, arrival) {
  const { previous, next, nearest, method } = align(series, arrival);
  const valid = hour => Number.isFinite(hour?.visibilityMeters) && hour.visibilityMeters >= 0;
  let visibilityMeters = null;
  if (nearest && valid(previous) && valid(next)) {
    visibilityMeters = Math.min(previous.visibilityMeters, next.visibilityMeters);
  }
  let weatherContext = null;
  if (nearest) {
    const { timestamp, visibilityMeters: unused, ...fields } = nearest;
    weatherContext = {
      ...fields,
      timestamp: iso(timestamp),
      alignmentMethod: method === "exact" ? "exact" : "nearest-hour",
    };
  }
  return {
    arrivalTimestamp: iso(arrival),
    visibilityMeters,
    alignmentMethod: method === "between" ? "lower-of-two" : method,
    previousForecastTimestamp: iso(previous?.timestamp),
    nextForecastTimestamp: iso(next?.timestamp),
    dataStatus: !nearest ? "unavailable" : visibilityMeters === null ? "unknown" : "available",
    weatherContext,
    source: series?.source ?? null,
  };
}

export function alignAirQuality(series, arrival) {
  const { nearest, method } = align(series, arrival);
  return {
    label: "Regional air quality forecast (US AQI)",
    dataStatus: Number.isFinite(nearest?.usAqi) ? "available" : "unavailable",
    alignmentMethod: method === "between" ? "nearest-hour" : method,
    timestamp: iso(nearest?.timestamp),
    pm2_5: nearest?.pm2_5 ?? null,
    pm10: nearest?.pm10 ?? null,
    usAqi: nearest?.usAqi ?? null,
    source: series?.source ?? null,
  };
}
