import { Router } from "express";
import { createTripController } from "../controllers/trip.controller.js";
import { tripParams, tripRequest } from "../schemas/trip.schema.js";
import { validate } from "../middleware/validate.js";

function inputMessage(field) {
  if (field === "departureTime") return "Use an ISO 8601 departureTime with Z or a timezone offset.";
  if (field === "flexibilityHours") return "flexibilityHours must be an integer from 0 to 2.";
  if (field === "travelMode") return "Only car travel is supported.";
  if (field) return "Check " + field + ". Use an Indian city with a name and valid coordinates.";
  return "Provide origin, destination and departureTime in a JSON object without extra fields.";
}

export function createTripRoutes(service) {
  const router = Router();
  const controller = createTripController(service);
  router.post("/analyze",
    validate("body", tripRequest, "INVALID_JOURNEY_INPUT", inputMessage),
    controller.analyze
  );
  router.get("/:tripId",
    validate("params", tripParams, "INVALID_TRIP_ID", "Use the UUID returned by trip analysis."),
    controller.retrieve
  );
  return router;
}
