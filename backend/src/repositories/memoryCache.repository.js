import { nowSeconds } from "../config/storage.js";

export function createMemoryCache({ maxEntries = 500, clock = nowSeconds } = {}) {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) throw new RangeError("Invalid capacity");
  const entries = new Map();

  return {
    async get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      entries.delete(key);
      if (entry.expiresAt <= clock()) return null;

      // Move recent reads to the end without changing their expiry.
      entries.set(key, entry);
      return structuredClone(entry.value);
    },

    async set(key, value, ttlSeconds) {
      if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 0) throw new RangeError("Invalid TTL");
      if (ttlSeconds === 0) return entries.delete(key);
      const now = clock();
      const entry = { value: structuredClone(value), expiresAt: now + ttlSeconds };
      entries.delete(key);
      if (entries.size >= maxEntries) {
        for (const [id, item] of entries) {
          if (item.expiresAt <= now) entries.delete(id);
        }
        if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
      }
      entries.set(key, entry);
    },

    async delete(key) {
      return entries.delete(key);
    },
  };
}
