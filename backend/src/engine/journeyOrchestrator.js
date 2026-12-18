import { randomUUID } from "node:crypto";
import { getDrivingRoute } from "../services/routing.service.js";
import { getWeatherForecast } from "../services/weather.service.js";
import { getAirQualityForecast } from "../services/airQuality.service.js";
import { validateJourney } from "../schemas/journey.schema.js";
import { ProviderError } from "../utils/http.js";
import { JourneyError } from "./errors.js";
import { sampleRoute } from "./routeSampler.js";
import { calculateOffsets, iso } from "./etaCalculator.js";
import { normalizeForecast } from "./forecastAdapter.js";
import { optimizeDepartures } from "./departureOptimizer.js";

// Direct engine callers can still supply the original plain provider functions.
function unpack(result, provider, clock) {
  if (result?.metadata) {
    return { value: result.value, source: { ...result.metadata, retrievedAt: result.metadata.fetchedAt } };
  }
  return { value: result, source: { provider, retrievedAt: iso(clock()) } };
}

async function loadForecast(kind, fetchBatch, checkpoints, clock, provider) {
  try {
    const { value: batch, source } = unpack(await fetchBatch(checkpoints), provider, clock);
    const series = normalizeForecast(batch, checkpoints, kind, source);
    return { series, source };
  } catch (error) {
    const malformed = error.code === "INVALID_RESPONSE" || error instanceof JourneyError;
    const code = malformed ? "INCOMPLETE_FORECAST" : "FORECAST_UNAVAILABLE";
    const message = error.code === "PROVIDER_TIMEOUT" ? "Forecast request timed out" : "No usable forecast batch";
    return { series: new Map(), source: { provider, retrievedAt: null, code, message } };
  }
}

export async function analyzeJourney(input, options = {}) {
  const {
    clock = () => Math.floor(Date.now() / 1000),
    routing = getDrivingRoute,
    weather = getWeatherForecast,
    airQuality = getAirQualityForecast,
    tripId = randomUUID(),
    limits,
    fixture = false,
  } = options;
  const now = clock();
  const journey = validateJourney(input, now);
  const { origin, destination, requestedDeparture, flexibilityHours } = journey;
  let routeResult;
  try {
    routeResult = await routing(origin, destination);
  } catch (error) {
    if (error instanceof JourneyError) throw error;
    const code = error.code === "INVALID_RESPONSE" ? "INVALID_ROUTE_GEOMETRY" : "ROUTE_UNAVAILABLE";
    if (error instanceof ProviderError && error.code === "PROVIDER_TIMEOUT") {
      throw new JourneyError("PROVIDER_TIMEOUT", "Routing provider timed out");
    }
    throw new JourneyError(code, "Road route unavailable");
  }
  const routeProvider = fixture ? "Demo fixture" : "openrouteservice by HeiGIT / OpenStreetMap contributors";
  const { value: route, source: routeSource } = unpack(routeResult, routeProvider, clock);
  const sampled = sampleRoute(route, limits);
  const { checkpoints, etaEstimationMethod } = calculateOffsets(route, sampled);
  options.signal?.throwIfAborted();
  const [meteo, air] = await Promise.all([
    loadForecast("weather", weather, checkpoints, clock, fixture ? "Demo fixture" : "Open-Meteo"),
    loadForecast("air", airQuality, checkpoints, clock, fixture ? "Demo fixture" : "Open-Meteo / CAMS"),
  ]);

  options.signal?.throwIfAborted();
  const comparison = optimizeDepartures({
    now, requestedDeparture, flexibilityHours, checkpoints,
    weather: meteo.series, airQuality: air.series,
  });
  const { candidates, selectedWindow, rankedAlternatives, preferredWindow, comparisonExplanation } = comparison;
  const incomplete = candidates.some(window => !window.eligibleForRanking);
  const missingAir = candidates.some(window =>
    window.checkpointForecasts.some(point => point.airQuality.dataStatus !== "available")
  );
  const limitations = [
    "Travel times are estimates without live traffic or stops.",
    "Forecasts are regional model estimates. Conditions between checkpoints can differ.",
    "Visibility comparisons cannot establish road safety. Regional US AQI is separate.",
  ];
  if (incomplete) limitations.push("Only fully covered visibility windows are ranked.");
  if (missingAir) limitations.push("Regional US AQI coverage is incomplete.");

  return {
    tripId, analysisVersion: "2.0", generatedAt: iso(clock()),
    origin, destination, requestedDeparture: iso(requestedDeparture), flexibilityHours,
    route: {
      geometry: route.geometry, distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds, provider: routeSource.provider, etaEstimationMethod,
    },
    checkpoints, selectedWindow, departureAlternatives: candidates, rankedAlternatives,
    preferredWindow, comparisonExplanation,
    dataSources: { route: routeSource, weather: meteo.source, airQuality: air.source },
    dataStatus: {
      visibility: selectedWindow.completenessStatus,
      weatherCode: meteo.source.code ?? (incomplete ? "INCOMPLETE_FORECAST" : null),
      airQuality: air.source.code ? "unavailable" : missingAir ? "incomplete" : "available",
      airQualityCode: air.source.code ?? (missingAir ? "INCOMPLETE_FORECAST" : null),
    },
    limitations,
  };
}
