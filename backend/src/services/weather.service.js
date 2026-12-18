import { fetchForecast } from "./forecast.js";

const endpoint = "https://api.open-meteo.com/v1/forecast";
export const weatherUnits = {
  visibility: "m",
  temperature_2m: "°C",
  relative_humidity_2m: "%",
  weather_code: "wmo code",
  precipitation: "mm",
  wind_speed_10m: "km/h",
};

export function getWeatherForecast(locations) {
  return fetchForecast(endpoint, locations, weatherUnits, (hourly, i) => ({
    visibilityMeters: hourly.visibility?.[i] ?? null,
    temperatureC: hourly.temperature_2m[i],
    relativeHumidityPercent: hourly.relative_humidity_2m[i],
    weatherCode: hourly.weather_code[i],
    precipitationMm: hourly.precipitation[i],
    windSpeedKmh: hourly.wind_speed_10m[i],
  }));
}
