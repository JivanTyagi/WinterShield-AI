import { z } from "zod";
import { latitude, longitude, location } from "../schemas/location.schema.js";
import { fetchJson } from "../utils/http.js";

const baseUrl = "https://api.heigit.org/openrouteservice/v2";
const timing = z.object({
  duration: z.number().nonnegative(),
  way_points: z.tuple([z.int().nonnegative(), z.int().nonnegative()]),
});
const segments = z.array(z.object({
  steps: z.array(timing).optional(),
  duration: z.number().optional(),
  way_points: timing.shape.way_points.optional(),
}));
const route = z.object({
  type: z.literal("Feature"),
  geometry: z.object({
    type: z.literal("LineString"),
    coordinates: z.array(z.tuple([longitude, latitude])).min(2),
  }),
  properties: z.object({
    segments: segments.catch([]),
    summary: z.object({
      distance: z.number().positive(),
      duration: z.number().positive(),
    }),
  }),
});

const responseSchema = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(route).min(1),
});

export async function getDrivingRoute(start, end, apiKey = process.env.ORS_API_KEY) {
  const points = [location.parse(start), location.parse(end)];
  const coordinates = points.map(point => [point.longitude, point.latitude]);
  const key = apiKey?.trim();
  if (!key) throw new Error("ORS_API_KEY is required for routing");

  // Only send the key to the configured official endpoint.
  const base = (process.env.ORS_BASE_URL || baseUrl).replace(/\/$/, "");
  if (base !== baseUrl) throw new Error("Invalid ORS_BASE_URL");

  const url = base + "/directions/driving-car/geojson";
  const data = await fetchJson(url, responseSchema, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({ coordinates }),
  });

  const { geometry, properties } = data.features[0];
  const steps = properties.segments.flatMap(segment => segment.steps?.length ? segment.steps : [segment]);
  return {
    geometry,
    ...(steps.length && steps.every(step => step.way_points) ? { steps } : {}),
    distanceMeters: properties.summary.distance,
    durationSeconds: properties.summary.duration,
  };
}
