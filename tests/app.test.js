import { once } from "node:events";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../backend/src/app.js";
import { ProviderError } from "../backend/src/utils/http.js";

const geocode = vi.fn();
let server;
let baseUrl;

beforeAll(async () => {
  const app = createApp({ geocode });
  app.set("env", "production");
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  geocode.mockReset();
});

async function expectError(response, status, code, message) {
  expect(response.status).toBe(status);
  const requestId = response.headers.get("x-request-id");
  expect(requestId).toBeTruthy();
  expect(await response.json()).toEqual({
    success: false,
    error: { code, message, requestId },
  });
}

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
  await expectError(response, 400, "INVALID_QUERY", "Invalid query parameters");
});

test("malformed JSON gets a generic error without echoing the body", async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"example":',
  });
  await expectError(response, 400, "INVALID_JSON", "Invalid JSON");
});

test("unknown routes return a JSON error", async () => {
  const response = await fetch(`${baseUrl}/unknown`);
  await expectError(response, 404, "ROUTE_NOT_FOUND", "Route not found");
});

test("requests receive unique server-generated IDs", async () => {
  const first = await fetch(`${baseUrl}/api/health`, { headers: { "X-Request-Id": "client" } });
  const second = await fetch(`${baseUrl}/api/health`);
  const id = first.headers.get("x-request-id");
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  expect(second.headers.get("x-request-id")).not.toBe(id);
});

test("location search trims the query and returns at most five Indian matches", async () => {
  const place = {
    id: 1, name: "Panipat", state: "Haryana", country: "India",
    latitude: 29.38747, longitude: 76.96825, timezone: "Asia/Kolkata",
  };
  const matches = Array.from({ length: 6 }, (_, index) => ({ ...place, id: index + 1 }));
  geocode.mockResolvedValue([{ ...place, country: "Nepal" }, ...matches]);
  const response = await fetch(`${baseUrl}/api/locations?q=%20Panipat%20`);
  expect(response.status).toBe(200);
  expect(geocode).toHaveBeenCalledExactlyOnceWith("Panipat", 5);
  expect(await response.json()).toEqual({ success: true, data: matches.slice(0, 5) });
});

test.each(["", "q=", "q=%20%20", "q=P", "q=" + "x".repeat(101), "q=ab&q=cd", "q=ab&count=99"])(
  "invalid location query %s never reaches the provider", async query => {
    const response = await fetch(`${baseUrl}/api/locations?${query}`);
    await expectError(response, 400, "INVALID_QUERY", "Supply only q with 2 to 100 characters.");
    expect(geocode).not.toHaveBeenCalled();
  }
);

test("a location search with no matches returns an empty list", async () => {
  geocode.mockResolvedValue([]);
  const response = await fetch(`${baseUrl}/api/locations?q=unknown`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, data: [] });
});

test("repeated location searches reuse the first valid response", async () => {
  const place = {
    id: 2, name: "Chandigarh", state: "Chandigarh", country: "India",
    latitude: 30.73629, longitude: 76.7884, timezone: "Asia/Kolkata",
  };
  geocode.mockResolvedValue([place]);
  const first = await fetch(`${baseUrl}/api/locations?q=Chandigarh`);
  const second = await fetch(`${baseUrl}/api/locations?q=chandigarh`);
  expect(first.headers.get("x-cache")).toBe("miss");
  expect(second.headers.get("x-cache")).toBe("hit");
  expect(await second.json()).toEqual(await first.json());
  expect(geocode).toHaveBeenCalledTimes(1);
});

test.each([
  [new ProviderError("private details"), 502, "PROVIDER_UNAVAILABLE", "Provider unavailable. Try again later."],
  [new ProviderError("private details", true, "PROVIDER_TIMEOUT"), 504, "PROVIDER_TIMEOUT", "Provider timed out. Try again later."],
  [new Error("private details"), 500, "INTERNAL_ERROR", "Internal server error"],
])("search failures return a sanitized HTTP response for $1", async (error, status, code, message) => {
  geocode.mockRejectedValue(error);
  const response = await fetch(`${baseUrl}/api/locations?q=Panipat`);
  await expectError(response, status, code, message);
});
