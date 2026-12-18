import { z } from "zod";

const positive = z.coerce.number().int().positive();
const settings = z.object({
  FRONTEND_ORIGINS: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  RATE_WINDOW_SECONDS: positive.default(60),
  LOCATION_RATE_LIMIT: positive.default(30),
  ANALYSIS_RATE_LIMIT: positive.default(5),
  JSON_LIMIT_BYTES: positive.default(16384),
  REQUEST_TIMEOUT_MS: positive.max(29000).default(25000),
});

export function httpConfig(env = process.env) {
  const values = settings.parse(env);
  const origins = values.FRONTEND_ORIGINS.split(",").map(origin => origin.trim()).filter(Boolean);
  for (const origin of origins) {
    if (!/^https?:\/\//.test(origin) || new URL(origin).origin !== origin) {
      throw new Error("FRONTEND_ORIGINS must contain exact HTTP or HTTPS origins");
    }
  }
  return {
    origins,
    windowSeconds: values.RATE_WINDOW_SECONDS,
    locationLimit: values.LOCATION_RATE_LIMIT,
    analysisLimit: values.ANALYSIS_RATE_LIMIT,
    bodyBytes: values.JSON_LIMIT_BYTES,
    timeoutMs: values.REQUEST_TIMEOUT_MS,
  };
}
