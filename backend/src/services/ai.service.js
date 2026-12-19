import { availableWindow } from "../agents/journeyTools.js";
import { ApiError } from "../middleware/errorHandler.js";
import { createMemoryCache } from "../repositories/memoryCache.repository.js";
import { runAgent } from "../agents/agentGraph.js";

export function createAiService(trips, config, clock, providers, consume) {
  const cache = createMemoryCache({ clock, maxEntries: 200 });
  return async function respond(tripId, body, signal) {
    const snapshot = await trips.retrieve(tripId);
    const { report, expiresAt } = snapshot;
    const departure = body.activeDepartureTimestamp ?? report.requestedDeparture;
    const active = report.departureAlternatives.find(w => w.departureTimestamp === departure);
    if (!active) throw new ApiError(400, "INVALID_DEPARTURE", "Select an analysed departure window.");
    const now = clock() * 1000;
    const best = availableWindow(report, now);
    const key = [tripId, report.generatedAt, expiresAt, departure, best?.departureTimestamp, Date.parse(departure) <= now].join("|");
    if (!body.message) {
      const cached = await cache.get(key);
      if (cached) return cached;
    }
    await consume?.("ai");
    signal?.throwIfAborted();
    const result = await runAgent({
      snapshot, active, config, providers, signal, now, question: body.message, history: body.history,
    });
    const ttl = Math.floor(Date.parse(expiresAt) / 1000) - clock();
    if (ttl <= 0) throw new ApiError(404, "TRIP_NOT_FOUND", "Trip not found or expired.");
    const finished = clock() * 1000;
    if (best?.departureTimestamp !== availableWindow(report, finished)?.departureTimestamp ||
        (Date.parse(departure) > now && Date.parse(departure) <= finished)) {
      throw new ApiError(409, "WINDOW_ELAPSED", "A departure has passed. Retry to compare remaining windows.");
    }
    const { answer, ...details } = result;
    const data = { ...details, tripId, activeDepartureTimestamp: departure, generatedAt: new Date(clock() * 1000).toISOString() };
    if (body.message) return { ...data, answer, suggestedQuestions: ["Which checkpoint has the lowest visibility?", "Is any forecast information missing?"] };
    data.summary = answer;
    if (data.provider !== "deterministic-fallback") await cache.set(key, data, ttl);
    return data;
  };
}
