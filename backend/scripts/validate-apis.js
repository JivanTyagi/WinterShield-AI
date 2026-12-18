import dotenv from "dotenv";
import { searchLocations } from "../src/services/geocoding.service.js";
import { getDrivingRoute } from "../src/services/routing.service.js";
import { getWeatherForecast } from "../src/services/weather.service.js";
import { getAirQualityForecast } from "../src/services/airQuality.service.js";
import { ProviderError } from "../src/utils/http.js";

dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });

function report(status, service, details) {
  console.log(`${status.padEnd(7)} ${service} — ${details}`);
  if (status === "FAIL") process.exitCode = 1;
}

function safeMessage(error) {
  if (error instanceof ProviderError) return error.message;
  if (error.message === "Invalid ORS_BASE_URL") return "Check ORS_BASE_URL";
  return "Unexpected configuration or validation error";
}

async function findCity(name, state) {
  try {
    const places = await searchLocations(name);
    const city = places.find(place =>
      place.name === name && place.state === state && place.country === "India"
    );
    if (!city) {
      report("FAIL", "Geocoding", `No verified match for ${name}, ${state}`);
      return;
    }
    report("PASS", "Geocoding", `${name} (${city.latitude}, ${city.longitude})`);
    return city;
  } catch (error) {
    report("FAIL", "Geocoding", `${name} — ${safeMessage(error)}`);
  }
}

async function checkRoute(start, end) {
  if (!process.env.ORS_API_KEY?.trim()) {
    report("SKIPPED", "Routing", "Missing ORS_API_KEY");
    return;
  }
  if (!start || !end) {
    report("SKIPPED", "Routing", "Both verified cities are required");
    return;
  }

  try {
    const route = await getDrivingRoute(start, end);
    const points = route.geometry.coordinates;
    if (points.length < 3) {
      report("FAIL", "Routing", "No intermediate route coordinate");
      return;
    }

    // Use an actual interior vertex, not the midpoint between the cities.
    const [longitude, latitude] = points[Math.floor(points.length / 2)];
    const km = (route.distanceMeters / 1000).toFixed(1);
    const minutes = Math.round(route.durationSeconds / 60);
    report("PASS", "Routing", `${km} km, estimated ${minutes} min, ${points.length} vertices`);
    console.log(`        Route point (${latitude}, ${longitude})`);
    return { name: "Route point", latitude, longitude };
  } catch (error) {
    report("FAIL", "Routing", safeMessage(error));
  }
}

async function checkForecast(service, load, field, locations) {
  if (!locations.length) {
    report("SKIPPED", service, "No verified locations");
    return;
  }

  try {
    // The services validate units, array lengths and UTC timestamps.
    const forecasts = await load(locations);
    const counts = forecasts.map(({ hourly }) =>
      hourly.filter(hour => Number.isFinite(hour[field])).length
    );
    const coverage = counts.map((count, i) =>
      `${locations[i].name} ${count}/${forecasts[i].hourly.length}`
    );
    const status = counts.every(count => count > 0) ? "PASS" : "FAIL";
    report(status, service, coverage.join(", ") + " hourly values (UTC)");
  } catch (error) {
    report("FAIL", service, safeMessage(error));
  }
}

console.log("WinterShield AI | Live API checks | Panipat to Chandigarh");
const start = await findCity("Panipat", "Haryana");
const end = await findCity("Chandigarh", "Chandigarh");
const checkpoint = await checkRoute(start, end);
const locations = [start, checkpoint, end].filter(Boolean);

await checkForecast("Weather forecast (visibility)", getWeatherForecast, "visibilityMeters", locations);
await checkForecast("Regional air quality forecast (US AQI)", getAirQualityForecast, "usAqi", locations);
