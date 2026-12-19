import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ApiError } from "../middleware/errorHandler.js";

// A separate key prefix keeps counters independent of the hashed forecast cache.
export function dailyQuota(client, table, limits, clock) {
  return async function consume(kind) {
    const day = Math.floor(clock() / 86400);
    try {
      await client.send(new UpdateCommand({
        TableName: table, Key: { cacheKey: "quota:" + kind + ":" + day },
        UpdateExpression: "SET expiresAt = :expiry ADD #used :one",
        ConditionExpression: "attribute_not_exists(#used) OR #used < :limit",
        ExpressionAttributeNames: { "#used": "used" },
        ExpressionAttributeValues: { ":expiry": (day + 2) * 86400, ":limit": limits[kind], ":one": 1 },
      }));
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") {
        throw new ApiError(429, "DAILY_LIMIT", "Daily demo limit reached. Try again after midnight UTC.");
      }
      throw new ApiError(503, "QUOTA_UNAVAILABLE", "Request limits temporarily unavailable. Try again soon.");
    }
  };
}
