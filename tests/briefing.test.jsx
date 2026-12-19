// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";
import { input, options, now } from "../backend/scripts/fixtures/journey.js";
import { createAiService } from "../backend/src/services/ai.service.js";
import { aiConfig } from "../backend/src/config/ai.js";
import JourneyAssistant from "../frontend/src/components/ai/JourneyAssistant";
import Comparison from "../frontend/src/components/dashboard/Comparison";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("briefing presents selected and remaining windows once, including missing-provider labels", async () => {
  const report = await analyzeJourney(input, options);
  const retrieve = async () => ({ report, expiresAt: new Date((now + 3600) * 1000).toISOString() });
  const service = createAiService({ retrieve }, aiConfig({}), () => now, []);
  const data = await service(report.tripId, {});
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: true, data })));
  render(<JourneyAssistant tripId={report.tripId} departure={report.requestedDeparture}/>);
  fireEvent.click(screen.getByText("Generate briefing"));
  expect(await screen.findByText("500 m higher")).toBeTruthy();
  expect(screen.getByText(/Report summary · no AI/)).toBeTruthy();
  expect(screen.getByText("Selected departure")).toBeTruthy();
  expect(screen.getByText(/Most favourable remaining visibility/)).toBeTruthy();
  expect(screen.getByText(/Checkpoint 1 · 800 m/)).toBeTruthy();
  expect(screen.getByText(/Regional US AQI available/)).toBeTruthy();
});

test("elapsed original rank stays inspectable without being presented as the best future time", async () => {
  const report = await analyzeJourney(input, options);
  const { container } = render(<Comparison report={report} departure={report.requestedDeparture}
    now={Date.parse(report.preferredWindow.departureTimestamp)} choose={() => {}}/>);
  expect(container.querySelector(".insight strong").textContent).toContain("10:30");
  expect(screen.getByRole("button", { name: /#1/ }).textContent).toContain("Past");
});
