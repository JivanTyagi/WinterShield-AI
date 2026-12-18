import { z } from "zod";
import { location } from "../schemas/location.schema.js";
import { fetchJson } from "../utils/http.js";

const place = location.extend({
  id: z.int().positive(),
  name: z.string().min(1),
  admin1: z.string().nullish(),
  country_code: z.literal("IN"),
  country: z.string().min(1),
  timezone: z.string().min(1).nullish(),
});

// Open-Meteo omits results when there are no matches.
const responseSchema = z.object({
  results: z.array(place).optional(),
  generationtime_ms: z.number().optional(),
}).refine(data => data.results !== undefined || data.generationtime_ms !== undefined);

export async function searchLocations(name, count = 5) {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({
    name: z.string().trim().min(2).parse(name),
    count: z.int().min(1).max(100).parse(count),
    language: "en",
    countryCode: "IN",
    format: "json",
  });

  const { results = [] } = await fetchJson(url, responseSchema);
  return results.map(({ admin1, country_code, ...place }) => ({
    ...place,
    state: admin1 ?? null,
    timezone: place.timezone ?? null,
  }));
}
