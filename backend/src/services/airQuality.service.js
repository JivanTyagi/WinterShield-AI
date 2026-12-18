import { fetchForecast } from "./forecast.js";

const endpoint = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const airQualityUnits = {
  pm2_5: "μg/m³",
  pm10: "μg/m³",
  us_aqi: "USAQI",
};

// Regional forecasts using US AQI, not Indian AQI or street-level sensor readings.
export function getAirQualityForecast(locations) {
  return fetchForecast(endpoint, locations, airQualityUnits, (hourly, i) => ({
    pm25MicrogramsPerM3: hourly.pm2_5[i],
    pm10MicrogramsPerM3: hourly.pm10[i],
    usAqi: hourly.us_aqi[i],
  }));
}
