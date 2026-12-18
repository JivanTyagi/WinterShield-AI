import { validateSchedule } from "../schemas/journey.schema.js";
import { alignWeather, alignAirQuality } from "./timeAlignment.js";
import { analyzeCheckpoint, summarizeVisibility } from "./concernEngine.js";
import { iso } from "./etaCalculator.js";

function analyzeWindow(departure, checkpoints, weather, airQuality) {
  const checkpointForecasts = checkpoints.map(point => {
    const arrival = departure + point.offsetSeconds;
    return analyzeCheckpoint(point,
      alignWeather(weather.get(point.checkpointId), arrival),
      alignAirQuality(airQuality.get(point.checkpointId), arrival));
  });
  const metrics = summarizeVisibility(checkpoints, checkpointForecasts);
  const eligibleForRanking = metrics.completenessStatus === "complete";
  const limitations = [];
  if (!eligibleForRanking) limitations.push("Missing visibility at one or more checkpoints.");
  if (checkpointForecasts.at(-1).dataStatus === "unavailable") {
    limitations.push("Destination arrival lacks forecast coverage.");
  }
  if (checkpointForecasts.some(point => point.airQuality.dataStatus !== "available")) {
    limitations.push("Regional US AQI unavailable for some or all checkpoints.");
  }
  return {
    departureTimestamp: iso(departure),
    estimatedArrivalTimestamp: checkpointForecasts.at(-1).estimatedArrival,
    checkpointForecasts,
    ...metrics,
    eligibleForRanking,
    limitations,
    rankingReasons: eligibleForRanking ? ["Complete visibility coverage"]
      : ["Excluded because visibility coverage is incomplete"],
  };
}

export function optimizeDepartures(input) {
  const { now, checkpoints, weather, airQuality = new Map() } = input;
  const { requestedDeparture, flexibilityHours } = validateSchedule(input, now);
  const candidates = [];
  for (let hour = -flexibilityHours; hour <= flexibilityHours; hour++) {
    const departure = requestedDeparture + hour * 3600;
    if (departure >= now) candidates.push(analyzeWindow(departure, checkpoints, weather, airQuality));
  }

  const deviation = window => Math.abs(Date.parse(window.departureTimestamp) / 1000 - requestedDeparture);
  const rankedAlternatives = candidates.filter(window => window.eligibleForRanking);
  rankedAlternatives.sort((a, b) =>
    b.minimumVisibilityMeters - a.minimumVisibilityMeters ||
    b.distanceWeightedAverageVisibilityMeters - a.distanceWeightedAverageVisibilityMeters ||
    deviation(a) - deviation(b) ||
    Date.parse(a.departureTimestamp) - Date.parse(b.departureTimestamp)
  );
  rankedAlternatives.forEach((window, index) => {
    const next = rankedAlternatives[index + 1];
    if (!next) return;
    let reason = "Earlier departure";
    if (window.minimumVisibilityMeters !== next.minimumVisibilityMeters) {
      reason = "Higher minimum visibility";
    } else if (window.distanceWeightedAverageVisibilityMeters !== next.distanceWeightedAverageVisibilityMeters) {
      reason = "Higher distance-weighted mean visibility";
    } else if (deviation(window) !== deviation(next)) {
      reason = "Closer to the requested departure";
    }
    window.rankingReasons.push(reason + " compared with " + next.departureTimestamp);
  });
  const preferredWindow = rankedAlternatives[0] ?? null;
  return {
    candidates,
    selectedWindow: candidates.find(window => window.departureTimestamp === iso(requestedDeparture)),
    rankedAlternatives,
    preferredWindow,
    comparisonExplanation: preferredWindow
      ? "Most favourable forecast visibility among compared windows"
      : "No compared window has complete forecast visibility.",
  };
}
