// @vitest-environment jsdom
import { test, afterEach, vi, expect } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import JourneyAssistant from "../frontend/src/components/ai/JourneyAssistant";

const departure = "2026-12-20T03:00:00.000Z";
const view = (id = "fixture", time = departure) => <JourneyAssistant key={id + time} tripId={id} departure={time}/>;
const response = (extra = {}) => Response.json({ success: true, data: {
  tripId: "fixture", activeDepartureTimestamp: departure, provider: "bedrock", summary: "Forecast details",
  limitations: ["Test"], toolsUsed: [], evidence: [{ id: "summary", label: "800 m" }], ...extra,
} });
const click = name => fireEvent.click(screen.getByText(name));
const chat = () => {
  click("Ask about this journey");
  fireEvent.change(screen.getByLabelText("Journey question"), { target: { value: "Compare" } });
  click("Send");
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("briefing is opt-in and displays provider and supporting facts", async () => {
  const api = vi.fn(async () => response());
  vi.stubGlobal("fetch", api);
  render(view());
  expect(api).not.toHaveBeenCalled();
  click("Generate briefing");
  expect(screen.getByText("Preparing briefing…")).toBeTruthy();
  expect(await screen.findByText(/Amazon Bedrock/)).toBeTruthy();
  expect(screen.getByText("800 m")).toBeTruthy();
});
test("chat sends selected departure and clears when trip changes", async () => {
  const api = vi.fn(async () => response({ summary: null, answer: "Result", provider: "gemini" }));
  vi.stubGlobal("fetch", api);
  const page = render(view());
  chat();
  expect(await screen.findByText("Result")).toBeTruthy();
  expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ message: "Compare", history: [], activeDepartureTimestamp: departure });
  page.rerender(view("other"));
  expect(screen.queryByText("Result")).toBeNull();
});
test("stale briefing aborted on window change", async () => {
  let finish;
  const api = vi.fn(() => new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", api);
  const page = render(view());
  click("Generate briefing");
  page.rerender(view("fixture", "2026-12-20T04:00:00.000Z"));
  expect(api.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => finish(response()));
  expect(screen.queryByText("Forecast details")).toBeNull();
});
test("retry and label deterministic response", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(Error()).mockResolvedValueOnce(response({ provider: "deterministic-fallback" })));
  render(view());
  click("Generate briefing");
  await screen.findByRole("alert");
  click("Retry");
  expect(await screen.findByText(/Report summary · no AI/)).toBeTruthy();
  expect(screen.queryByText(/Amazon Bedrock/)).toBeNull();
});
