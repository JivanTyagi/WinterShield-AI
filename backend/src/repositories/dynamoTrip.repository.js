import { nowSeconds } from "../config/storage.js";
import { dynamoItems } from "./dynamoItem.js";

export function createDynamoTrips({ client, table, ttlSeconds = 3600, clock = nowSeconds }) {
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) throw new RangeError("Invalid trip TTL");
  const items = dynamoItems(client, table, clock);
  return {
    async save(report) {
      if (!report?.tripId) throw new Error("Missing trip ID");
      const createdAt = clock();
      const expiresAt = createdAt + ttlSeconds;
      await items.put({
        tripId: report.tripId, createdAt, expiresAt, analysisVersion: report.analysisVersion ?? "unknown",
      }, "report", report);
      return { expiresAt: new Date(expiresAt * 1000).toISOString() };
    },
    async findById(tripId) {
      const item = await items.get({ tripId }, "report", true);
      return item && { report: item.report, expiresAt: new Date(item.expiresAt * 1000).toISOString() };
    },
    delete: tripId => items.delete({ tripId }),
  };
}
