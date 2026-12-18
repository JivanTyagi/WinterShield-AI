import { withinDeadline } from "../middleware/deadline.js";

function sendReport(res, { report, expiresAt }, isSnapshot) {
  res.json({
    success: true,
    data: report,
    meta: { expiresAt, isSnapshot, refreshed: false },
  });
}

export function createTripController(service) {
  return {
    async analyze(req, res) {
      const snapshot = await withinDeadline(req, signal => service.analyze(res.locals.body, signal));
      const { checkpoints, departureAlternatives, dataStatus, dataSources } = snapshot.report;
      res.locals.metrics = {
        checkpointCount: checkpoints.length,
        candidateCount: departureAlternatives.length,
        dataCompleteness: dataStatus.visibility,
        weatherCache: dataSources.weather.cacheStatus,
        airQualityCache: dataSources.airQuality.cacheStatus,
      };
      sendReport(res, snapshot, false);
    },

    async retrieve(req, res) {
      const snapshot = await withinDeadline(req, () => service.retrieve(res.locals.params.tripId));
      sendReport(res, snapshot, true);
    },
  };
}
