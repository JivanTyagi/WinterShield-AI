import { once } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import { createApp } from "../backend/src/app.js";
import { httpConfig } from "../backend/src/config/http.js";
import { validateBackend } from "../backend/scripts/validate-backend.js";
import { input, options, now, route } from "../backend/scripts/fixtures/journey.js";

const origin = { ...input.origin, name: "Panipat", state: "Haryana", country: "India" };
const destination = { ...input.destination, name: "Chandigarh", state: "Chandigarh", country: "India" };
const body = { origin, destination, departureTime: "2026-12-20T03:00:00Z" };
const json = { "Content-Type": "application/json" };
let server;

async function start(overrides = {}, settings = {}) {
  const app = createApp({
    ...options,
    geocode: async name => [name === "Panipat" ? origin : destination],
    http: { ...httpConfig({}), ...settings },
    ...overrides,
  });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

afterEach(() => server?.close());

function post(base, data = body, headers = {}) {
  return fetch(base + "/api/trips/analyze", {
    method: "POST", headers: { ...json, ...headers }, body: JSON.stringify(data),
  });
}

test("configured origin receives a restricted preflight and security headers", async () => {
  const base = await start();
  const origin = "http://localhost:5173";
  const response = await fetch(base + "/api/trips/analyze", {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
  });
  expect(response.status).toBe(204);
  expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.has("x-powered-by")).toBe(false);
  expect(response.headers.get("x-request-id")).toBeTruthy();
});

test("unexpected origins are rejected before provider access", async () => {
  const routing = vi.fn();
  const base = await start({ routing });
  const response = await post(base, body, { Origin: "https://example.invalid" });
  expect(response.status).toBe(403);
  expect(response.headers.has("access-control-allow-origin")).toBe(false);
  expect((await response.json()).error.code).toBe("ORIGIN_DENIED");
  expect(routing).not.toHaveBeenCalled();
  expect(() => httpConfig({ FRONTEND_ORIGINS: "*" })).toThrow();
});

test("limits use distinct counters, ignore forwarded IPs and reset on time", async () => {
  let time = now;
  const base = await start({ clock: () => time }, { analysisLimit: 1, locationLimit: 2 });
  const url = base + "/api/locations?q=Panipat";
  expect((await post(base, {})).status).toBe(400);
  const blocked = await post(base, {}, { "X-Forwarded-For": "192.0.2.1" });
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("60");
  expect((await blocked.json()).error.code).toBe("RATE_LIMITED");
  expect((await fetch(url)).status).toBe(200);
  expect((await fetch(url)).status).toBe(200);
  expect((await fetch(url)).status).toBe(429);
  time += 60;
  expect((await fetch(url)).status).toBe(200);
  expect((await post(base, {})).status).toBe(400);
});

test("oversized and malformed bodies fail before routing", async () => {
  const routing = vi.fn();
  const base = await start({ routing }, { bodyBytes: 80 });
  const large = await post(base);
  expect(large.status).toBe(413);
  expect((await large.json()).error.code).toBe("BODY_TOO_LARGE");
  const malformed = await fetch(base + "/api/trips/analyze", { method: "POST", headers: json, body: "{" });
  expect(malformed.status).toBe(400);
  expect((await malformed.json()).error.code).toBe("INVALID_JSON");
  expect(routing).not.toHaveBeenCalled();
});

test("a late route cannot launch forecasts or save a trip after the 504", async () => {
  const weather = vi.fn();
  const save = vi.fn();
  const pending = Promise.withResolvers();
  const base = await start({ routing: () => pending.promise, weather, trips: { save } }, { timeoutMs: 30 });
  const result = await post(base);
  expect(result.status).toBe(504);
  expect((await result.json()).error.code).toBe("REQUEST_TIMEOUT");
  pending.resolve(route);
  await new Promise(resolve => setImmediate(resolve));
  expect(weather).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test("structured logs omit URLs, trip IDs, credentials and personal details", async () => {
  const records = [];
  const base = await start({ logger: record => records.push(record) });
  const response = await post(base, body, { Authorization: "private-test-marker" });
  const { data } = await response.json();
  await fetch(base + "/api/trips/" + data.tripId);
  await fetch(base + "/api/locations?q=private-search");
  await fetch(base + "/api/locations?q=x");
  expect(records[0]).toMatchObject({
    method: "POST", requestId: response.headers.get("x-request-id"), responseStatus: 200,
    checkpointCount: 3, candidateCount: 5, dataCompleteness: "complete",
  });
  expect(records[2].cacheStatus).toBe("miss");
  expect(records[3].errorCode).toBe("INVALID_QUERY");
  const text = JSON.stringify(records);
  for (const key of [data.tripId, "private-test-marker", "private-search", "Panipat", "latitude"]) {
    expect(text).not.toContain(key);
  }
});

test("smoke workflow checks a saved report using one routing request", async () => {
  const routing = vi.fn(options.routing);
  const base = await start({ routing });
  const lines = [];
  expect(await validateBackend(base, line => lines.push(line), now * 1000)).toBe(true);
  expect(lines.at(-1)).toBe("PASS 6 | FAIL 0 | SKIPPED 0");
  expect(routing).toHaveBeenCalledTimes(1);
});

test("smoke workflow flags an incomplete report while still checking retrieval", async () => {
  const base = await start({ weather: async () => { throw new Error("offline"); } });
  const lines = [];
  expect(await validateBackend(base, line => lines.push(line), now * 1000)).toBe(false);
  expect(lines.at(-1)).toContain("INCOMPLETE");
  expect(lines).toContain("PASS | Saved report matches original");
});
