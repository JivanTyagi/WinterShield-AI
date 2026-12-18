import dotenv from "dotenv";
import { searchLocations } from "../src/services/geocoding.service.js";
import { analyzeJourney } from "../src/engine/journeyOrchestrator.js";
import { JourneyError } from "../src/engine/errors.js";
import { ProviderError } from "../src/utils/http.js";
import { printJourney } from "./print-journey.js";

dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });

async function city(name, state) {
  const matches = await searchLocations(name);
  const match = matches.find(p => p.name === name && p.state === state && p.country === "India");
  if (!match) throw new JourneyError("INVALID_JOURNEY_INPUT", "No verified match for " + name);
  return match;
}

async function validate() {
  if (!process.env.ORS_API_KEY?.trim()) {
    console.log("SKIPPED | Missing ORS_API_KEY");
    return;
  }
  console.log("LIVE FORECAST VALIDATION | Panipat to Chandigarh | Open-Meteo / CAMS");
  console.log("© openrouteservice.org by HeiGIT | Map data © OpenStreetMap contributors");
  const origin = await city("Panipat", "Haryana");
  const destination = await city("Chandigarh", "Chandigarh");
  const requestedDeparture = (Math.floor(Date.now() / 3600000) + 3) * 3600;
  const report = await analyzeJourney({ origin, destination, requestedDeparture });
  printJourney(report);
  if (report.dataStatus.weatherCode || report.dataStatus.airQualityCode) {
    console.log("INCOMPLETE", report.dataStatus);
    process.exitCode = 1;
  } else {
    console.log("PASS | Live forecast analysis completed");
  }
}

try {
  await validate();
} catch (error) {
  const known = error instanceof ProviderError || error instanceof JourneyError;
  console.error("FAIL", known ? error.code + " " + error.message : "Check configuration and connectivity");
  process.exitCode = 1;
}
