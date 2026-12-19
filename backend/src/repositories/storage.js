import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { createDynamoCache } from "./dynamoCache.repository.js";
import { createDynamoTrips } from "./dynamoTrip.repository.js";
import { dailyQuota } from "./dailyQuota.js";

export function cloudStorage(config, clock, client) {
  if (config.provider !== "dynamodb") return {};
  const { tripTable, cacheTable, tripTtl, limits } = config;
  if (!tripTable || !cacheTable || tripTable === cacheTable) throw Error("Two distinct DynamoDB tables required");
  client ??= DynamoDBDocumentClient.from(new DynamoDBClient({
    maxAttempts: 1, requestHandler: { connectionTimeout: 1000, requestTimeout: 2500, throwOnRequestTimeout: true },
  }));
  return {
    trips: createDynamoTrips({ client, table: tripTable, ttlSeconds: tripTtl, clock }),
    cache: createDynamoCache({ client, table: cacheTable, clock }),
    consume: dailyQuota(client, cacheTable, limits, clock),
  };
}
