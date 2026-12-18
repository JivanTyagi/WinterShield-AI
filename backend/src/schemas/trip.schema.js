import { z } from "zod";
import { location } from "./location.schema.js";

// Accept a city from location search and discard unrelated client fields.
const city = location.extend({
  name: z.string().trim().min(1).max(100),
  country: z.literal("India"),
});

export const tripRequest = z.strictObject({
  origin: city,
  destination: city,
  departureTime: z.iso.datetime({ offset: true }),
  flexibilityHours: z.int().min(0).max(2).default(2),
  travelMode: z.literal("car").default("car"),
});

export const tripParams = z.object({ tripId: z.uuidv4().toLowerCase() });
