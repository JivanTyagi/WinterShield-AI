import { afterEach, expect, test, vi } from "vitest";
import { aiConfig } from "../backend/src/config/ai.js";
import { providersFor } from "../backend/src/providers/aiProviderFactory.js";
import { createAiService } from "../backend/src/services/ai.service.js";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";
import { input, options, now } from "../backend/scripts/fixtures/journey.js";

const generateContent = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

const env = { AI_PROVIDER: "gemini", GEMINI_API_KEY: "fixture", GEMINI_MODEL: "fixture-model", AI_FALLBACK_ENABLED: "false" };
const names = settings => providersFor(aiConfig(settings)).map(client => client.name);

afterEach(() => generateContent.mockReset());

test("Gemini primary never calls Bedrock and missing settings fail closed", () => {
  expect(names(env)).toEqual(["gemini"]);
  expect(names({ ...env, AI_FALLBACK_ENABLED: "true" })).toEqual(["gemini"]);
  expect(names({ ...env, GEMINI_API_KEY: "" })).toEqual([]);
  expect(names({ ...env, GEMINI_MODEL: " " })).toEqual([]);
  expect(names({ ...env, AI_PROVIDER: "unknown" })).toEqual([]);
});

test("restoring Bedrock preserves opt-in Gemini fallback", () => {
  const restored = { ...env, AI_PROVIDER: "bedrock" };
  expect(names(restored)).toEqual(["bedrock"]);
  expect(names({ ...restored, AI_FALLBACK_ENABLED: "true" })).toEqual(["bedrock", "gemini"]);
});

test("briefing and chat use Gemini through LangGraph with fallback disabled", async () => {
  const report = await analyzeJourney(input, options);
  const trips = { retrieve: async () => ({ report, expiresAt: new Date((now + 60) * 1000).toISOString() }) };
  const respond = createAiService(trips, aiConfig(env), () => now);
  const reply = part => ({ candidates: [{ finishReason: "STOP", content: { role: "model", parts: [part] } }] });
  const text = id => reply({ text: JSON.stringify({ answer: "Forecasts may vary.", evidenceIds: [id] }) });
  generateContent.mockResolvedValueOnce(text("summary"))
    .mockResolvedValueOnce(reply({ functionCall: { name: "get_data_status", args: {}, id: "check" } }))
    .mockResolvedValueOnce(text("status"));
  const insight = await respond(report.tripId, {});
  expect(insight.provider).toBe("gemini");
  expect(insight.summary).toContain("800 m");
  const chat = await respond(report.tripId, { message: "Is any data missing?" });
  expect(chat.provider).toBe("gemini");
  expect(chat.toolsUsed).toEqual(["Data status"]);
  expect(chat.evidence[0].id).toBe("status");
  expect(generateContent).toHaveBeenCalledTimes(3);
  expect(generateContent.mock.calls[2][0].contents.at(-1).parts[0].functionResponse.id).toBe("check");
  generateContent.mockRejectedValueOnce(Object.assign(Error(), { status: 503 }));
  expect((await respond(report.tripId, { message: "Explain" })).provider).toBe("deterministic-fallback");
});
