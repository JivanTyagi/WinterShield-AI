import { JourneyError } from "./errors.js";

function weatherFields(hour) {
  return {
    visibilityMeters: hour.visibilityMeters ?? null,
    temperatureCelsius: hour.temperatureC ?? null,
    relativeHumidity: hour.relativeHumidityPercent ?? null,
    weatherCode: hour.weatherCode ?? null,
    precipitationMm: hour.precipitationMm ?? null,
    windSpeed: hour.windSpeedKmh ?? null,
  };
}

function airFields(hour) {
  return {
    pm2_5: hour.pm25MicrogramsPerM3 ?? null,
    pm10: hour.pm10MicrogramsPerM3 ?? null,
    usAqi: hour.usAqi ?? null,
  };
}

// Phase 1 already validates provider units and arrays. Key the ordered batch
// by checkpoint ID so even two checkpoints in the same grid cell stay distinct.
export function normalizeForecast(batch, checkpoints, kind, source) {
  if (!Array.isArray(batch) || batch.length !== checkpoints.length) {
    throw new JourneyError("INCOMPLETE_FORECAST", "Unexpected forecast location count");
  }
  const series = new Map();
  batch.forEach(({ location, gridPoint, hourly }, index) => {
    const point = checkpoints[index];
    if (location.latitude !== point.latitude || location.longitude !== point.longitude) {
      throw new JourneyError("INCOMPLETE_FORECAST", "Forecast request order mismatch");
    }
    let previous = -Infinity;
    const hours = hourly.map(hour => {
      const timestamp = Date.parse(hour.timeUtc) / 1000;
      if (!Number.isFinite(timestamp) || timestamp % 3600 !== 0 || timestamp <= previous) {
        throw new JourneyError("INCOMPLETE_FORECAST", "Invalid forecast times");
      }
      previous = timestamp;
      const fields = kind === "weather" ? weatherFields(hour) : airFields(hour);
      return { timestamp, ...fields };
    });
    series.set(point.checkpointId, { checkpointId: point.checkpointId, source, gridPoint, hours });
  });
  return series;
}
