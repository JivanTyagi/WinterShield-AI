import { createHash } from "node:crypto";
import { nowSeconds } from "../config/storage.js";

export function cacheKey(provider, parameters) {
  const hash = createHash("sha256").update(JSON.stringify(parameters)).digest("hex");
  return provider + ":v1:" + hash;
}

export function createCacheService(repository, clock = nowSeconds) {
  const pending = new Map();

  async function readOrFetch(key, { provider, ttl, fetchData, complete = () => true }) {
    if (ttl > 0) {
      try {
        const entry = await repository.get(key);
        if (entry && Date.parse(entry.metadata.expiresAt) > clock() * 1000) {
          return { value: entry.value, metadata: { ...entry.metadata, cacheStatus: "hit" } };
        }
      } catch {
        // The provider remains usable when the cache is down.
      }
    }

    const value = await fetchData();
    const fetched = clock();
    const metadata = {
      provider, cacheStatus: "bypass",
      fetchedAt: new Date(fetched * 1000).toISOString(), expiresAt: null,
    };
    const result = { value, metadata };
    if (ttl > 0 && complete(value)) {
      metadata.cacheStatus = "miss";
      metadata.expiresAt = new Date((fetched + ttl) * 1000).toISOString();
      try {
        await repository.set(key, result, ttl);
      } catch {
        metadata.cacheStatus = "bypass";
        metadata.expiresAt = null;
      }
    }
    return result;
  }

  return async function load(request) {
    const key = cacheKey(request.provider, request.parameters);
    // Share the entire lookup, even if a future remote repository is slow.
    if (pending.has(key)) {
      const result = await pending.get(key);
      return { value: result.value, metadata: { ...result.metadata, cacheStatus: "shared" } };
    }

    const task = readOrFetch(key, request);
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  };
}
