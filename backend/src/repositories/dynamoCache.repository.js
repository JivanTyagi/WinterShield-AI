import { nowSeconds } from "../config/storage.js";
import { dynamoItems } from "./dynamoItem.js";

export function createDynamoCache({ client, table, clock = nowSeconds }) {
  const items = dynamoItems(client, table, clock);
  return {
    async get(cacheKey) {
      const item = await items.get({ cacheKey }, "value");
      return item ? item.value : null;
    },
    async set(cacheKey, value, ttlSeconds) {
      if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 0) throw new RangeError("Invalid TTL");
      if (ttlSeconds === 0) return items.delete({ cacheKey });
      const now = clock();
      await items.put({
        cacheKey, expiresAt: now + ttlSeconds,
        provider: value?.metadata?.provider ?? "unknown",
        fetchedAt: value?.metadata?.fetchedAt ?? new Date(now * 1000).toISOString(),
      }, "value", value);
    },
    delete: cacheKey => items.delete({ cacheKey }),
  };
}
