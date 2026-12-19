import { z } from "zod";

const seconds = z.coerce.number().int().nonnegative().max(31536000);
const capacity = z.coerce.number().int().positive();

const settings = z.object({
  STORAGE_PROVIDER: z.enum(["memory", "dynamodb"]).default("memory"),
  TRIP_TABLE_NAME: z.string().optional(),
  CACHE_TABLE_NAME: z.string().optional(),
  DAILY_ANALYSIS_LIMIT: capacity.default(100),
  DAILY_AI_LIMIT: capacity.default(200),
  TRIP_TTL_SECONDS: seconds.positive().default(3600),
  TRIP_MAX_ENTRIES: capacity.default(200),
  CACHE_MAX_ENTRIES: capacity.default(500),
  GEOCODING_CACHE_TTL_SECONDS: seconds.default(86400),
  WEATHER_CACHE_TTL_SECONDS: seconds.default(900),
  AIR_QUALITY_CACHE_TTL_SECONDS: seconds.default(900),
  ROUTE_CACHE_TTL_SECONDS: seconds.default(86400),
  ROUTE_CACHE_ENABLED: z.enum(["true", "false"]).default("false"),
});

export function storageConfig(env = process.env) {
  const values = settings.parse(env);
  return {
    provider: values.STORAGE_PROVIDER,
    tripTable: values.TRIP_TABLE_NAME,
    cacheTable: values.CACHE_TABLE_NAME,
    limits: { analysis: values.DAILY_ANALYSIS_LIMIT, ai: values.DAILY_AI_LIMIT },
    tripTtl: values.TRIP_TTL_SECONDS,
    tripLimit: values.TRIP_MAX_ENTRIES,
    cacheLimit: values.CACHE_MAX_ENTRIES,
    geocodingTtl: values.GEOCODING_CACHE_TTL_SECONDS,
    weatherTtl: values.WEATHER_CACHE_TTL_SECONDS,
    airQualityTtl: values.AIR_QUALITY_CACHE_TTL_SECONDS,
    routeTtl: values.ROUTE_CACHE_ENABLED === "true" ? values.ROUTE_CACHE_TTL_SECONDS : 0,
  };
}

export const nowSeconds = () => Math.floor(Date.now() / 1000);
