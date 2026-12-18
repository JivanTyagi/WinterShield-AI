import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { fetchJson } from "../backend/src/utils/http.js";

const url = "https://example.invalid/data";
const schema = z.object({ value: z.number() });
const mockFetch = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("returns only the fields parsed by the schema", async () => {
  mockFetch.mockResolvedValue(Response.json({ value: 0, extra: true }));
  await expect(fetchJson(url, schema)).resolves.toEqual({ value: 0 });
});

test("passes POST options through without retrying a failed POST", async () => {
  mockFetch.mockResolvedValue(new Response(null, { status: 503 }));
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "sample" }),
  };

  await expect(fetchJson(url, schema, options)).rejects.toThrow("HTTP 503");
  expect(mockFetch).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining(options));
});

test.each([400, 401, 403, 429])("reports HTTP %i without exposing provider details", async status => {
  mockFetch.mockResolvedValue(new Response("private details", { status }));
  await expect(fetchJson(url, schema)).rejects.toMatchObject({
    message: `Provider returned HTTP ${status}`,
  });
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

test("does not retry before a provider's Retry-After deadline", async () => {
  mockFetch.mockResolvedValue(new Response(null, {
    status: 503,
    headers: { "Retry-After": "60" },
  }));
  await expect(fetchJson(url, schema)).rejects.toThrow("HTTP 503");
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

test("recovers from a temporary GET failure", async () => {
  mockFetch.mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ value: 7 }));

  const pending = fetchJson(url, schema);
  await vi.runAllTimersAsync();
  await expect(pending).resolves.toEqual({ value: 7 });
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

test("stops after one retry and sanitizes network errors", async () => {
  const error = new TypeError("private details", { cause: { code: "ECONNRESET" } });
  mockFetch.mockRejectedValue(error);

  const check = expect(fetchJson(url, schema)).rejects.toMatchObject({
    message: "Provider request failed",
  });
  await vi.runAllTimersAsync();
  await check;
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

test("aborts stalled requests and gives the retry a fresh timeout", async () => {
  mockFetch.mockImplementation((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  }));

  const check = expect(fetchJson(url, schema, { timeoutMs: 50 })).rejects.toThrow("timed out");
  await vi.advanceTimersByTimeAsync(50);
  expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
  await vi.runAllTimersAsync();
  await check;
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

test("rejects malformed JSON without exposing the response body", async () => {
  mockFetch.mockResolvedValue(new Response("private details"));
  await expect(fetchJson(url, schema)).rejects.toMatchObject({
    message: "Provider returned invalid JSON",
  });
});

test("rejects a valid JSON response with an invalid shape", async () => {
  mockFetch.mockResolvedValue(Response.json({ value: null }));
  await expect(fetchJson(url, schema)).rejects.toThrow("expected schema");
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

test("a timeout also covers a stalled response body without replaying POST", async () => {
  mockFetch.mockImplementation(async (url, { signal }) => ({
    ok: true,
    json: () => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    }),
  }));

  const pending = fetchJson(url, schema, { method: "POST", timeoutMs: 50 });
  const check = expect(pending).rejects.toThrow("timed out");
  await vi.advanceTimersByTimeAsync(50);
  await check;
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
