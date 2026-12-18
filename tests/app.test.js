import { once } from "node:events";
import { afterAll, beforeAll, expect, test } from "vitest";
import app from "../backend/src/app.js";

let server;
let baseUrl;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => {
  server.close();
});

test("health returns the application name, status and current UTC time", async () => {
  const start = Date.now();
  const response = await fetch(`${baseUrl}/api/health`);
  const data = await response.json();

  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(data.status).toBe("ok");
  expect(data.application).toBe("WinterShield AI");
  expect(data.timestamp).toMatch(/Z$/);
  expect(Date.parse(data.timestamp)).toBeGreaterThanOrEqual(start);
  expect(Date.parse(data.timestamp)).toBeLessThanOrEqual(Date.now());
});

test("health rejects unexpected query parameters", async () => {
  const response = await fetch(`${baseUrl}/api/health?extra=1`);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Invalid query parameters" });
});

test("malformed JSON gets a generic error without echoing the body", async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"example":',
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Invalid JSON" });
});

test("unknown routes return a JSON error", async () => {
  const response = await fetch(`${baseUrl}/unknown`);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Route not found" });
});
