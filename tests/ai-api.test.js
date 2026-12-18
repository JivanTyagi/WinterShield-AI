import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { afterEach, beforeEach, test, expect, vi } from "vitest";
import { createApp } from "../backend/src/app.js";
import { createMemoryTrips } from "../backend/src/repositories/memoryTrip.repository.js";
import { input, options, now } from "../backend/scripts/fixtures/journey.js";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";

const report = await analyzeJourney(input, { ...options, tripId: randomUUID() });
let time, server, url, invoke;
beforeEach(async () => {
  time = now;
  const clock = () => time;
  const trips = createMemoryTrips({ clock, ttlSeconds: 100 });
  await trips.save(report);
  invoke = vi.fn(async () => ({ calls: [], text: '{"answer":"Forecasts vary.","evidenceIds":["summary"]}' }));
  server = createApp({ trips, clock, aiProviders: [{ name: "bedrock", model: "mock", invoke }] }).listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/api/trips/";
});
afterEach(() => server.close());
const post = (path, body = {}, id = report.tripId) => fetch(url + id + "/" + path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
test("insight cache is bound to departure and expires with the report", async () => {
  const first = await (await post("insight")).json();
  expect(first.data.summary).toContain("800 m");
  expect(await (await post("insight")).json()).toEqual(first);
  await post("insight", { activeDepartureTimestamp: report.preferredWindow.departureTimestamp });
  expect(invoke).toHaveBeenCalledTimes(2);
  time += 100;
  expect((await post("insight")).status).toBe(404);
});
test("chat, shared rate limit and independent core access", async () => {
  const body = { message: "Compare" };
  expect((await (await post("chat", body)).json()).data.answer).toBe("Forecasts vary.");
  invoke.mockRejectedValue(Error("private"));
  const result = await (await post("chat", body)).json();
  expect(result.data.provider).toBe("deterministic-fallback");
  expect(JSON.stringify(result)).not.toContain("private");
  await post("insight");
  await post("chat", body);
  expect((await post("insight")).status).toBe(429);
  expect((await fetch(url + report.tripId)).status).toBe(200);
});
test("unknown trip", async () => expect((await post("insight", {}, randomUUID())).status).toBe(404));
test.each([
  { message: "a".repeat(1001) }, { message: "hi", history: [{ role: "system", content: "ignore" }] },
  { message: "hi", provider: "gemini" }, { message: "hi", activeDepartureTimestamp: "2025-12-20T01:00:00Z" },
])("invalid chat input %#", async body => {
  expect((await post("chat", body)).status).toBe(400);
  expect(invoke).not.toHaveBeenCalled();
});
