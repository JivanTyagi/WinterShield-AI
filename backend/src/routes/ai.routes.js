import { Router } from "express";
import { z } from "zod";
import { tripParams } from "../schemas/trip.schema.js";
import { validate } from "../middleware/validate.js";
import { withinDeadline } from "../middleware/deadline.js";
import { createAiService } from "../services/ai.service.js";
import { aiConfig } from "../config/ai.js";

export function createAiRoutes(trips, clock, options) {
  const router = Router();
  const config = { ...(options.aiConfig ?? aiConfig()) };
  config.timeout = Math.min(config.timeout, Math.max(1, options.http.timeoutMs - 250));
  const respond = createAiService(trips, config, clock, options.aiProviders, options.consume);
  const insight = z.strictObject({ activeDepartureTimestamp: z.iso.datetime().optional() });
  const chat = insight.extend({
    message: z.string().trim().min(1).max(config.question),
    history: z.array(z.strictObject({
      role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1500),
    })).max(config.history).default([]),
  });
  for (const [path, schema] of [["insight", insight], ["chat", chat]]) {
    router.post("/:tripId/" + path,
      validate("params", tripParams, "INVALID_TRIP_ID", "Use a valid journey ID."),
      validate("body", schema, "INVALID_AI_INPUT", "Check the question, history and departure."),
      async (req, res) => {
        const disconnect = new AbortController();
        res.once("close", () => disconnect.abort());
        const data = await withinDeadline(req, signal =>
          respond(res.locals.params.tripId, res.locals.body, AbortSignal.any([signal, disconnect.signal])));
        res.locals.metrics = { toolCallCount: data.toolsUsed.length };
        res.locals.provider = data.provider;
        res.json({ success: true, data });
      });
  }
  return router;
}
