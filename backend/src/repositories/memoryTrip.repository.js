import { createMemoryCache } from "./memoryCache.repository.js";
import { nowSeconds } from "../config/storage.js";

export function createMemoryTrips({ maxEntries = 200, ttlSeconds = 3600, clock = nowSeconds } = {}) {
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) throw new RangeError("Invalid trip TTL");
  const store = createMemoryCache({ maxEntries, clock });
  return {
    async save(trip) {
      if (!trip?.tripId) throw new Error("Missing trip ID");
      const expiresAt = new Date((clock() + ttlSeconds) * 1000).toISOString();
      await store.set(trip.tripId, { report: trip, expiresAt }, ttlSeconds);
      return { expiresAt };
    },

    async findById(tripId) {
      const snapshot = await store.get(tripId);
      if (snapshot && Date.parse(snapshot.expiresAt) <= clock() * 1000) return null;
      return snapshot;
    },

    async delete(tripId) {
      return store.delete(tripId);
    },
  };
}
