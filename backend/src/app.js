import { createAiRoutes } from "./routes/ai.routes.js";
import { cloudStorage } from "./repositories/storage.js";
import express from "express";
import healthRoutes from "./routes/health.routes.js";
import { createLocationRoutes } from "./routes/location.routes.js";
import { createTripRoutes } from "./routes/trip.routes.js";
import { createTripService } from "./services/trip.service.js";
import { createMemoryTrips } from "./repositories/memoryTrip.repository.js";
import { storageConfig, nowSeconds } from "./config/storage.js";
import { createCachedProviders } from "./services/cachedProviders.js";
import { requestId } from "./middleware/requestId.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { httpConfig } from "./config/http.js";
import { security } from "./middleware/security.js";
import { rateLimiter } from "./middleware/rateLimiter.js";
import { requestLog } from "./middleware/requestLog.js";

export function createApp(options = {}) {
  const { config = storageConfig(), clock = nowSeconds } = options;
  options = { ...cloudStorage(config, clock, options.dynamo), ...options };
  const providers = createCachedProviders({ ...options, config, clock });
  const trips = options.trips ?? createMemoryTrips({
    maxEntries: config.tripLimit, ttlSeconds: config.tripTtl, clock,
  });
  const tripService = createTripService({ trips, providers, clock, consume: options.consume });
  const app = express();
  const http = options.http ?? httpConfig();
  app.locals.timeoutMs = http.timeoutMs;
  app.disable("x-powered-by");
  app.use(requestId);
  const logger = options.logger ?? (record => console.log(JSON.stringify(record)));
  if (options.logger || app.get("env") !== "test") app.use(requestLog(logger));
  app.use("/api/trips", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(security(http.origins, options.gatewayCors));
  app.get("/api/locations", rateLimiter(http.locationLimit, http.windowSeconds, clock));
  app.post("/api/trips/analyze", rateLimiter(http.analysisLimit, http.windowSeconds, clock));
  app.post(["/api/trips/:tripId/insight", "/api/trips/:tripId/chat"],
    rateLimiter(Math.min(4, http.analysisLimit), http.windowSeconds, clock));
  app.use(express.json({ limit: http.bodyBytes }));
  app.use("/api", healthRoutes);
  app.use("/api", createLocationRoutes(providers.geocode));
  app.use("/api/trips", createTripRoutes(tripService));
  app.use("/api/trips", createAiRoutes(tripService, clock, { ...options, http }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
