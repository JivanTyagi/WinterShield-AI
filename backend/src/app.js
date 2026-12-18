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

export function createApp(options = {}) {
  const { config = storageConfig(), clock = nowSeconds } = options;
  const providers = createCachedProviders({ ...options, config, clock });
  const trips = options.trips ?? createMemoryTrips({
    maxEntries: config.tripLimit, ttlSeconds: config.tripTtl, clock,
  });
  const tripService = createTripService({ trips, providers, clock });
  const app = express();
  app.disable("x-powered-by");
  app.use(requestId);
  app.use("/api/trips", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json());
  app.use("/api", healthRoutes);
  app.use("/api", createLocationRoutes(providers.geocode));
  app.use("/api/trips", createTripRoutes(tripService));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp();
