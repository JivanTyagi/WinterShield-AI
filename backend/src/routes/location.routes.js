import { Router } from "express";
import { getLocations } from "../controllers/location.controller.js";
import { validateQuery } from "../middleware/validateQuery.js";
import { locationQuery } from "../schemas/location.schema.js";

export function createLocationRoutes(geocode) {
  const router = Router();
  router.get("/locations",
    validateQuery(locationQuery, "Supply only q with 2 to 100 characters."),
    getLocations(geocode)
  );
  return router;
}
