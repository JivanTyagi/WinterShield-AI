import { analyzeJourney } from "../engine/journeyOrchestrator.js";
import { ApiError } from "../middleware/errorHandler.js";

export function createTripService({ trips, providers, clock, consume }) {
  return {
    async analyze({ departureTime, ...journey }, signal) {
      await consume?.("analysis");
      signal?.throwIfAborted();
      // The engine generates the UUID, checks the departure range and converts to UTC.
      const report = await analyzeJourney(
        { ...journey, requestedDeparture: departureTime },
        { ...providers, clock, signal }
      );
      signal?.throwIfAborted();
      const { expiresAt } = await trips.save(report);
      return { report, expiresAt };
    },

    async retrieve(tripId) {
      const snapshot = await trips.findById(tripId);
      if (!snapshot || Date.parse(snapshot.expiresAt) <= clock() * 1000) {
        throw new ApiError(404, "TRIP_NOT_FOUND", "Trip not found or expired.");
      }
      return snapshot;
    },
  };
}
