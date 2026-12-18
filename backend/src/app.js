import express from "express";
import healthRoutes from "./routes/health.routes.js";
import { createLocationRoutes } from "./routes/location.routes.js";
import { searchLocations } from "./services/geocoding.service.js";
import { requestId } from "./middleware/requestId.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

export function createApp({ geocode = searchLocations } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(requestId);
  app.use(express.json());
  app.use("/api", healthRoutes);
  app.use("/api", createLocationRoutes(geocode));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp();
