export function requestLog(write) {
  return (req, res, next) => {
    const start = performance.now();
    res.once("finish", () => {
      const { requestId, errorCode, provider, cacheStatus, metrics } = res.locals;
      const status = res.statusCode;
      // Only use route patterns. Raw URLs may contain capability IDs or queries.
      write({
        timestamp: new Date().toISOString(),
        level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
        requestId,
        method: req.method,
        endpoint: req.route?.path ?? "unmatched",
        responseStatus: status,
        durationMs: Math.round(performance.now() - start),
        errorCode, provider, cacheStatus, ...metrics,
      });
    });
    next();
  };
}
