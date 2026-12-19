import { gzipSync, gunzipSync } from "node:zlib";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ApiError } from "../middleware/errorHandler.js";

// Only flat scalar metadata and one binary JSON payload go into each item.
export function dynamoItems(client, table, clock) {
  return {
    async get(Key, field, ConsistentRead = false) {
      const { Item } = await client.send(new GetCommand({ TableName: table, Key, ConsistentRead }));
      if (!Number.isSafeInteger(Item?.expiresAt) || Item.expiresAt <= clock()) return null;
      return { ...Item, [field]: JSON.parse(gunzipSync(Item[field]).toString("utf8")) };
    },
    async put(metadata, field, value) {
      const payload = gzipSync(JSON.stringify(value));
      let bytes = Buffer.byteLength(field) + payload.length;
      for (const [key, v] of Object.entries(metadata)) {
        // A DynamoDB number takes at most 21 bytes.
        bytes += Buffer.byteLength(key) + (typeof v === "number" ? 21 : Buffer.byteLength(v));
      }
      if (bytes > 400 * 1024) {
        throw new ApiError(413, "SNAPSHOT_TOO_LARGE", "Report exceeds storage capacity. Try a shorter journey.");
      }
      await client.send(new PutCommand({ TableName: table, Item: { ...metadata, [field]: payload } }));
    },
    async delete(Key) {
      const result = await client.send(new DeleteCommand({ TableName: table, Key, ReturnValues: "ALL_OLD" }));
      return Boolean(result.Attributes);
    },
  };
}
