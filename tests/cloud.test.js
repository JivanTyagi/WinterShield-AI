import { expect, test, vi } from "vitest";
import { once } from "node:events";
import { createApp } from "../backend/src/app.js";
import { validateBackend } from "../backend/scripts/validate-backend.js";
import { input, options, now } from "../backend/scripts/fixtures/journey.js";
import { randomBytes } from "node:crypto";
import { storageConfig } from "../backend/src/config/storage.js";
import { cloudStorage } from "../backend/src/repositories/storage.js";
import { loadSecrets } from "../backend/src/config/secrets.js";
import { createHandler } from "../backend/src/lambda.js";
import { apiOrigin } from "../frontend/src/services/apiOrigin.js";

const env = {
  STORAGE_PROVIDER: "dynamodb", TRIP_TABLE_NAME: "trips", CACHE_TABLE_NAME: "cache",
  DAILY_ANALYSIS_LIMIT: "1", DAILY_AI_LIMIT: "2", TRIP_TTL_SECONDS: "30",
  ORS_PARAMETER_NAME: "/demo/ors", GEMINI_PARAMETER_NAME: "/demo/google", AI_PROVIDER: "gemini",
  GEMINI_MODEL: "fixture", FRONTEND_ORIGINS: "https://fixture.example",
};
const config = storageConfig(env);
const params = { Parameters: [env.ORS_PARAMETER_NAME, env.GEMINI_PARAMETER_NAME]
  .map(Name => ({ Name, Type: "SecureString", Value: "fixture-only" })) };

function database() {
  const rows = new Map();
  const send = vi.fn(async command => {
    const { Key, Item, TableName, ExpressionAttributeValues: values } = command.input;
    const id = Item ?? Key;
    const key = TableName + (id.tripId ?? id.cacheKey);
    const old = rows.get(key);
    switch (command.constructor.name) {
      case "PutCommand": rows.set(key, structuredClone(Item)); return {};
      case "GetCommand": return { Item: structuredClone(old) };
      case "DeleteCommand": rows.delete(key); return { Attributes: old };
      case "UpdateCommand": {
        expect(command.input.ConditionExpression).toContain("#used < :limit");
        if (old?.used >= values[":limit"]) throw Object.assign(Error(), { name: "ConditionalCheckFailedException" });
        rows.set(key, { used: (old?.used ?? 0) + 1 });
        return {};
      }
      default: throw Error("Unexpected SDK operation");
    }
  });
  return { send, rows };
}

test("local storage needs no AWS and cloud configuration fails closed", () => {
  expect(cloudStorage(storageConfig({}))).toEqual({});
  expect(() => cloudStorage(storageConfig({ STORAGE_PROVIDER: "dynamodb" }))).toThrow();
  expect(() => storageConfig({ STORAGE_PROVIDER: "typo" })).toThrow();
});

test("compressed reports survive repository recreation, immediate reads and asynchronous TTL cleanup", async () => {
  let time = 1700000000;
  const db = database();
  const store = () => cloudStorage(config, () => time, db).trips;
  const report = { tripId: "example", analysisVersion: "2", geometry: Array(60000).fill([1.234, 5.678]), missing: null };
  const saved = await store().save(report);
  const row = db.rows.get("tripsexample");
  expect(row.expiresAt).toBe(time + 30);
  expect(row.report.length).toBeLessThan(400 * 1024);
  const result = await store().findById("example");
  expect(result.expiresAt).toBe(saved.expiresAt);
  expect(JSON.stringify(result.report) === JSON.stringify(report)).toBe(true);
  expect(db.send.mock.calls.at(-1)[0].input.ConsistentRead).toBe(true);
  time += 30;
  expect(await store().findById("example")).toBeNull();
  expect(await store().delete("example")).toBe(true);
  expect(await store().findById("example")).toBeNull();
});

test("cache preserves source time, missing values and expiry", async () => {
  let time = 1700000000;
  const db = database();
  const { cache } = cloudStorage(config, () => time, db);
  const value = { metadata: { provider: "fixture", fetchedAt: "2023-11-14T22:13:20.000Z" }, value: [0, null] };
  expect(await cache.get("hourly")).toBeNull();
  await cache.set("hourly", value, 10);
  time += 9;
  expect(await cache.get("hourly")).toEqual(value);
  expect(db.rows.get("cachehourly").fetchedAt).toBe(value.metadata.fetchedAt);
  time++;
  expect(await cache.get("hourly")).toBeNull();
  expect(await cache.set("hourly", value, 0)).toBe(true);
  expect(await cache.delete("hourly")).toBe(false);
});

test("incompressible payloads are rejected before DynamoDB", async () => {
  const db = database();
  const storage = cloudStorage(config, () => 100, db);
  const large = randomBytes(430000).toString("base64");
  await expect(storage.trips.save({ tripId: "example", large })).rejects.toMatchObject({ status: 413 });
  await expect(storage.cache.set("key", large, 10)).rejects.toMatchObject({ status: 413 });
  expect(db.send).not.toHaveBeenCalled();
});

test("UTC quotas are conditional, persistent, separate and fail closed", async () => {
  let time = 86399;
  const db = database();
  const consume = kind => cloudStorage(config, () => time, db).consume(kind);
  await consume("analysis");
  await expect(consume("analysis")).rejects.toMatchObject({ status: 429 });
  await consume("ai");
  await consume("ai");
  await expect(consume("ai")).rejects.toMatchObject({ status: 429 });
  time++;
  await consume("analysis");
  db.send.mockRejectedValueOnce(Error());
  await expect(consume("analysis")).rejects.toMatchObject({ status: 503 });
});

test("only active SecureStrings are requested with decryption", async () => {
  const ssm = { send: vi.fn(async () => params) };
  await loadSecrets(ssm, { ...env, AI_PROVIDER: "bedrock" });
  expect(ssm.send.mock.calls[0][0].input).toEqual({ Names: [env.ORS_PARAMETER_NAME], WithDecryption: true });
  await loadSecrets(ssm, { ...env, AI_PROVIDER: "bedrock", AI_FALLBACK_ENABLED: "true" });
  expect(ssm.send.mock.calls[1][0].input.Names).toHaveLength(2);
  await expect(loadSecrets({ send: async () => ({ Parameters: [] }) }, env)).rejects.toThrow();
});

const event = (path = "/api/health", method = "GET", ip = "192.0.2.1") => ({
  version: "2.0", rawPath: path, rawQueryString: "", routeKey: method + " " + path,
  headers: { origin: env.FRONTEND_ORIGINS, "content-type": "application/json" },
  requestContext: { stage: "$default", http: { method, path, sourceIp: ip, protocol: "HTTP/1.1" } },
});
const context = { awsRequestId: "fixture-request" };

test("HTTP API v2 reuses warm initialization, validates requests and leaves CORS headers to Gateway", async () => {
  const ssm = { send: vi.fn(async () => params) };
  const logger = vi.fn();
  const handler = createHandler({ env, ssm, dynamo: database(), logger });
  const response = await handler(event(), context);
  expect(response.statusCode).toBe(200);
  expect(JSON.parse(response.body).status).toBe("ok");
  expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  expect(response.headers["x-request-id"]).toBeTruthy();
  const invalid = { ...event("/api/trips/analyze", "POST"), body: "{}" };
  expect((await handler(invalid, context)).statusCode).toBe(400);
  expect((await handler({ ...event(), headers: { origin: "https://wrong.example" } }, context)).statusCode).toBe(403);
  expect(ssm.send).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(logger.mock.calls)).not.toContain("fixture-only");
});

test("HTTP API v2 IP limits use sourceIp, ignoring forwarded headers", async () => {
  const handler = createHandler({ env: { ...env, LOCATION_RATE_LIMIT: "1" },
    ssm: { send: async () => params }, dynamo: database(), logger: vi.fn() });
  const req = event("/api/locations");
  expect((await handler(req, context)).statusCode).toBe(400);
  req.headers["x-forwarded-for"] = "192.0.2.9";
  expect((await handler(req, context)).statusCode).toBe(429);
  expect((await handler(event("/api/locations", "GET", "192.0.2.2"), context)).statusCode).toBe(400);
});

test("SSM failure is sanitized, backed off and retried", async () => {
  const ssm = { send: vi.fn().mockRejectedValueOnce(Error("private failure")).mockResolvedValue(params) };
  const logger = vi.fn();
  const handler = createHandler({ env, ssm, dynamo: database(), logger });
  const res = await handler(event(), context);
  expect(res.statusCode).toBe(503);
  expect(JSON.stringify([res, logger.mock.calls])).not.toContain("private failure");
  await handler(event(), context);
  expect(ssm.send).toHaveBeenCalledTimes(1);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11000);
  try { expect((await handler(event(), context)).statusCode).toBe(200); }
  finally { clock.mockRestore(); }
});

test("production API URLs reject credentials and localhost and avoid duplicate api paths", () => {
  expect(apiOrigin("", false)).toBe("");
  expect(apiOrigin("https://fixture.example/api/", true)).toBe("https://fixture.example");
  for (const bad of ["http://localhost:5000", "https://localhost", "https://user@example.org", "https://example.org?secret=x"]) {
    expect(() => apiOrigin(bad, true)).toThrow();
  }
});

test("deployment smoke path covers CORS, AI and DynamoDB storage using only fixtures", async () => {
  const origin = { ...input.origin, name: "Panipat", state: "Haryana", country: "India" };
  const destination = { ...input.destination, name: "Chandigarh", state: "Chandigarh", country: "India" };
  const db = database();
  const invoke = vi.fn(async () => ({ calls: [], text: '{"answer":"Forecasts vary.","evidenceIds":["summary"]}' }));
  const app = createApp({
    ...options, config, dynamo: db, aiProviders: [{ name: "gemini", model: "fixture", invoke }],
    geocode: async name => [name === origin.name ? origin : destination],
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const lines = [];
    const base = "http://127.0.0.1:" + server.address().port;
    const result = await validateBackend(base, line => lines.push(line), now * 1000, { origin: "http://localhost:5173" });
    expect(lines.at(-1)).toBe("PASS 9 | FAIL 0 | SKIPPED 0");
    expect(result).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(2);
    const second = await fetch(base + "/api/trips/analyze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination, departureTime: "2026-12-20T03:00:00Z" }),
    });
    expect(second.status).toBe(429);
    expect((await second.json()).error.code).toBe("DAILY_LIMIT");
    const saved = [...db.rows.values()].find(row => row.tripId);
    const cold = createHandler({ env, ssm: { send: async () => params }, dynamo: db, logger: vi.fn() });
    const clock = vi.spyOn(Date, "now").mockReturnValue(now * 1000);
    try {
      const fresh = await cold(event("/api/trips/" + saved.tripId), context);
      expect(fresh.statusCode).toBe(200);
      expect(JSON.parse(fresh.body).data.tripId).toBe(saved.tripId);
    } finally { clock.mockRestore(); }
  } finally { server.close(); }
});
