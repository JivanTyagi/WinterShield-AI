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
      const snapshot = await service.analyze(res.locals.body);
      sendReport(res, snapshot, false);
    },

    async retrieve(req, res) {
      const snapshot = await service.retrieve(res.locals.params.tripId);
      sendReport(res, snapshot, true);
    },
  };
}
