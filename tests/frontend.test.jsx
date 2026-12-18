// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";
import { input, now, options } from "../backend/scripts/fixtures/journey.js";
import App from "../frontend/src/App";
import JourneyForm from "../frontend/src/components/journey/JourneyForm";
import Dashboard from "../frontend/src/components/dashboard/Dashboard";
import { departureIso, istFields, visibility } from "../frontend/src/utils/format";
import { getTrip } from "../frontend/src/services/api";

// Chrome covers actual map tiles and SVG layout. Here we check the shared view inputs.
vi.mock("../frontend/src/components/dashboard/RouteMap", () => ({
  default: ({ points, selected }) => <div data-testid="map">{points[selected].estimatedArrival}</div>,
}));
vi.mock("../frontend/src/components/dashboard/Charts", () => ({
  default: ({ points, selected }) => <div data-testid="charts">{points[selected].visibilityMeters} / {points[selected].airQuality.usAqi}</div>,
}));

const city = (name, latitude) => ({ name, id: latitude, country: "India", state: "Test", latitude, longitude: 76 });
const from = city("Alpha", 29);
const to = city("Beta", 30);
const ok = data => Response.json({ success: true, data });
let mock;
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  mock = vi.fn(async url => {
    if (url.endsWith("health")) return Response.json({ status: "ok" });
    if (url.includes("locations")) return ok([url.includes("Alpha") ? from : to]);
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", mock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("IST calendar fields cross midnight independently of device timezone", () => {
  expect(istFields(now * 1000 + 19 * 3600000)).toEqual({ day: "2026-12-21", hour: "00:30" });
  expect(departureIso("2026-12-21", "00:30", now * 1000)).toBe("2026-12-20T19:00:00.000Z");
  expect(() => departureIso("2026-12-20", "05:29", now * 1000)).toThrow("future");
  expect(() => departureIso("2026-12-22", "05:31", now * 1000)).toThrow("48 hours");
});

async function choose(label, name) {
  const field = screen.getByRole("combobox", { name: label });
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: name } });
  await screen.findByRole("option");
  fireEvent.keyDown(field, { key: "ArrowDown" });
  fireEvent.keyDown(field, { key: "Enter" });
}

test("keyboard selection, swapping and editing preserve only verified coordinates", async () => {
  const run = vi.fn();
  render(<JourneyForm journey={{ run }}/>);
  const submit = screen.getByText("Analyze Journey");
  fireEvent.click(submit);
  expect(screen.getByRole("alert").textContent).toContain("Select both");
  await choose("Origin", "Alpha");
  await choose("Destination", "Beta");
  fireEvent.click(screen.getByLabelText("Swap origin and destination"));
  expect(screen.getByLabelText("Origin").value).toBe("Beta, Test");
  fireEvent.click(submit);
  expect(run).toHaveBeenCalledWith(expect.objectContaining({ origin: to, destination: from, flexibilityHours: 2 }));
  fireEvent.change(screen.getByLabelText("Origin"), { target: { value: "Edited" } });
  fireEvent.click(submit);
  expect(run).toHaveBeenCalledTimes(1);
});

test("same city is rejected before submission", async () => {
  render(<App/>);
  await choose("Origin", "Alpha");
  await choose("Destination", "Alpha");
  fireEvent.click(screen.getByText("Analyze Journey"));
  expect(screen.getByRole("alert").textContent).toContain("different");
});

test("short input skips fetch, stale results cannot replace a newer search and Escape dismisses", async () => {
  vi.useFakeTimers();
  const pending = Promise.withResolvers();
  mock.mockReturnValueOnce(pending.promise);
  render(<JourneyForm journey={{}}/>);
  const field = screen.getByLabelText("Origin");
  const type = async value => {
    fireEvent.change(field, { target: { value } });
    await act(() => vi.advanceTimersByTimeAsync(301));
  };
  await type("A");
  expect(mock).not.toHaveBeenCalled();
  await type("Alpha");
  await type("Beta");
  await act(async () => pending.resolve(ok([from])));
  expect(screen.getByRole("option").textContent).toContain("Beta");
  fireEvent.keyDown(field, { key: "Escape" });
  expect(screen.queryByRole("option")).toBeNull();
});

test("pending submission is not duplicated and a cancelled response stays hidden", async () => {
  const report = await analyzeJourney(input, options);
  render(<App/>);
  await choose("Origin", "Alpha");
  await choose("Destination", "Beta");
  const pending = Promise.withResolvers();
  mock.mockReturnValueOnce(pending.promise);
  const form = screen.getByText("Analyze Journey").closest("form");
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(screen.getByText("Analyzing…").disabled).toBe(true);
  expect(mock.mock.calls.filter(([url]) => url.endsWith("analyze"))).toHaveLength(1);
  fireEvent.click(screen.getByText("Cancel"));
  await act(async () => pending.resolve(ok(report)));
  expect(sessionStorage.length).toBe(0);
  mock.mockResolvedValueOnce(ok(report));
  fireEvent.submit(form);
  await screen.findByText("Departure comparison");
  expect(sessionStorage.getItem("wintershield.lastTrip")).toBe(report.tripId);
});

test("inspection syncs the map, charts and checkpoint table without a new API call", async () => {
  const data = await analyzeJourney(input, options);
  render(<Dashboard data={data}/>);
  const other = data.preferredWindow;
  fireEvent.click(screen.getByRole("button", { name: /#1/ }));
  const point = other.checkpointForecasts[0];
  expect(screen.getByTestId("map").textContent).toBe(point.estimatedArrival);
  expect((await screen.findByTestId("charts")).textContent).toContain(String(point.visibilityMeters));
  expect(within(screen.getByRole("table")).getAllByText(visibility(point.visibilityMeters)).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByText("Checkpoint 2"));
  expect(screen.getByTestId("map").textContent).toBe(other.checkpointForecasts[1].estimatedArrival);
  expect(mock).not.toHaveBeenCalled();
});

test("partial reports show zero, missing visibility, unranked departures and unavailable AQI", async () => {
  const weather = async points => {
    const batch = await options.weather(points);
    batch[0].hourly[3].visibilityMeters = 0;
    batch[1].hourly[3].visibilityMeters = null;
    return batch;
  };
  const data = await analyzeJourney(input, { ...options, weather, airQuality: async () => [] });
  render(<Dashboard data={data}/>);
  expect(screen.getByRole("status").textContent).toContain("partial");
  const table = within(screen.getByRole("table"));
  expect(table.getByText("0 m")).toBeTruthy();
  expect(table.getAllByText("Unavailable").length).toBeGreaterThan(1);
  expect(screen.getByText("Incomplete · unranked")).toBeTruthy();
});

test("an expired saved report shows a recoverable message", async () => {
  sessionStorage.setItem("wintershield.lastTrip", "expired");
  render(<App/>);
  mock.mockResolvedValueOnce(Response.json({ error: { code: "TRIP_NOT_FOUND" } }, { status: 404 }));
  fireEvent.click(screen.getByText("View last saved journey"));
  expect((await screen.findByRole("alert")).textContent).toContain("expired");
});

test("network failures, throttling and invalid reports give useful messages", async () => {
  mock.mockRejectedValueOnce(new TypeError("offline"));
  await expect(getTrip({})).rejects.toThrow("Cannot reach");
  mock.mockResolvedValueOnce(Response.json({}, { status: 429, headers: { "Retry-After": "45" } }));
  await expect(getTrip({})).rejects.toThrow("45 seconds");
  mock.mockResolvedValueOnce(ok({ tripId: "bad" }));
  await expect(getTrip({})).rejects.toThrow("unexpected response");
});

test("an empty city response offers another search and a failed search can be retried", async () => {
  render(<JourneyForm journey={{}}/>);
  const field = screen.getByLabelText("Origin");
  mock.mockResolvedValueOnce(ok([]));
  fireEvent.change(field, { target: { value: "Empty" } });
  expect(screen.getByText("Searching India…")).toBeTruthy();
  expect(await screen.findByText(/No matches in India/)).toBeTruthy();
  mock.mockRejectedValueOnce(new Error("offline"));
  fireEvent.change(field, { target: { value: "Error" } });
  expect(await screen.findByText(/Cannot reach/)).toBeTruthy();
  await choose("Origin", "Alpha");
  expect(field.value).toBe("Alpha, Test");
});

test("routing errors stay visible and the planner can be submitted again", async () => {
  render(<App/>);
  await choose("Origin", "Alpha");
  await choose("Destination", "Beta");
  mock.mockResolvedValueOnce(Response.json({
    success: false, error: { code: "ROUTE_UNAVAILABLE", message: "Road route unavailable. Try again later." },
  }, { status: 502 }));
  fireEvent.click(screen.getByText("Analyze Journey"));
  expect((await screen.findByRole("alert")).textContent).toContain("Road route unavailable");
  expect(screen.getByText("Analyze Journey").disabled).toBe(false);
  expect(screen.getByLabelText("Origin").value).toBe("Alpha, Test");
});
