import { z } from "zod";
import { location } from "./location.schema.js";
import { JourneyError } from "../engine/errors.js";

const place = location.extend({ name: z.string().trim().min(1) });
const epoch = z.int().nonnegative().max(9999999999);
const departure = z.union([
  epoch,
  z.iso.datetime({ offset: true }).transform(value => Date.parse(value) / 1000),
]);

const schedule = z.object({
  requestedDeparture: departure,
  flexibilityHours: z.int().min(0).max(2).default(2),
});

export const journeySchema = schedule.extend({
  origin: place,
  destination: place,
  travelMode: z.literal("car").default("car"),
}).refine(({ origin, destination }) =>
  origin.latitude !== destination.latitude || origin.longitude !== destination.longitude,
  { message: "Origin and destination must differ", path: ["destination"] }
);

function parseInput(schema, input, now) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map(({ path, message }) => ({ path, message }));
    throw new JourneyError("INVALID_JOURNEY_INPUT", "Invalid journey parameters", issues);
  }
  const seconds = result.data.requestedDeparture - now;
  if (!epoch.safeParse(now).success || seconds < 0 || seconds > 48 * 3600) {
    throw new JourneyError("INVALID_JOURNEY_INPUT", "Departure must be within the next 48 hours");
  }
  return result.data;
}

export function validateJourney(input, now) {
  return parseInput(journeySchema, input, now);
}

export function validateSchedule(input, now) {
  return parseInput(schedule, input, now);
}

export function validateRoute(route, { maxDistanceMeters = 500000, maxDurationSeconds = 28800 } = {}) {
  if (route?.geometry?.type !== "LineString") {
    throw new JourneyError("INVALID_ROUTE_GEOMETRY", "A road LineString is required");
  }
  const { distanceMeters, durationSeconds } = route;
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0 ||
      !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new JourneyError("INVALID_ROUTE_GEOMETRY", "Expected positive route length and duration");
  }
  if (distanceMeters > maxDistanceMeters || durationSeconds > maxDurationSeconds) {
    throw new JourneyError("ROUTE_LIMIT_EXCEEDED", "Route exceeds the configured distance or duration limit");
  }
}
