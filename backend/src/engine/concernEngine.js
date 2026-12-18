export function analyzeCheckpoint(point, weather, airQuality) {
  const { arrivalTimestamp, ...forecast } = weather;
  let reason = "Visibility at the exact forecast hour.";
  if (weather.dataStatus === "unknown") reason = "A required visibility value is missing.";
  else if (weather.dataStatus === "unavailable") reason = "No usable forecast interval at arrival.";
  else if (weather.alignmentMethod === "lower-of-two") reason = "Lower visibility of the two surrounding hours.";
  return {
    checkpointId: point.checkpointId,
    estimatedArrival: arrivalTimestamp,
    ...forecast,
    airQuality,
    explanationReasons: [reason],
  };
}

export function summarizeVisibility(points, forecasts) {
  let worst = null;
  let known = 0;
  let weightedSum = 0;
  let coveredMeters = 0;
  forecasts.forEach((item, i) => {
    if (!Number.isFinite(item.visibilityMeters)) return;
    known++;
    if (!worst || item.visibilityMeters < worst.visibilityMeters) worst = item;

    // Each trapezoid covers one road interval. Never bridge an unknown point.
    const previous = forecasts[i - 1]?.visibilityMeters;
    if (!Number.isFinite(previous)) return;
    const meters = points[i].distanceFromOriginMeters - points[i - 1].distanceFromOriginMeters;
    weightedSum += meters * (previous + item.visibilityMeters) / 2;
    coveredMeters += meters;
  });

  return {
    minimumVisibilityMeters: worst?.visibilityMeters ?? null,
    worstVisibilityCheckpointId: worst?.checkpointId ?? null,
    distanceWeightedAverageVisibilityMeters: coveredMeters ? weightedSum / coveredMeters : null,
    knownCheckpointCount: known,
    totalCheckpointCount: points.length,
    coveragePercent: 100 * known / points.length,
    completenessStatus: known === points.length ? "complete" : known ? "partial" : "unavailable",
  };
}
