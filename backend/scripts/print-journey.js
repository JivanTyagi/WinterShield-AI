export function printJourney(report) {
  const { route, selectedWindow, preferredWindow, dataStatus } = report;
  console.log((route.distanceMeters / 1000).toFixed(1), "km |",
    Math.round(route.durationSeconds / 60), "estimated min |",
    report.checkpoints.length, "checkpoints |", route.etaEstimationMethod);
  console.log("Requested departure", report.requestedDeparture, "| All times UTC");
  for (const point of selectedWindow.checkpointForecasts) {
    console.log(point.checkpointId, point.estimatedArrival,
      "| visibility (m)", point.visibilityMeters ?? "unknown",
      "| regional US AQI", point.airQuality.usAqi ?? "unavailable");
  }
  console.log("Visibility", dataStatus.visibility, "| Regional air quality", dataStatus.airQuality);
  for (const [name, source] of Object.entries(report.dataSources)) {
    if (source.code) console.log(name, source.code, source.message);
  }
  for (const window of report.departureAlternatives) {
    const mean = window.distanceWeightedAverageVisibilityMeters;
    console.log(window.departureTimestamp, "| min (m)", window.minimumVisibilityMeters ?? "unknown",
      "| weighted mean (m)", mean?.toFixed(1) ?? "unknown",
      "| coverage", window.coveragePercent.toFixed(1) + "%", window.completenessStatus);
  }
  console.log(report.comparisonExplanation, preferredWindow?.departureTimestamp ?? "");
  if (preferredWindow) console.log(preferredWindow.rankingReasons.join(". "));
  for (const limit of report.limitations) console.log("-", limit);
}
