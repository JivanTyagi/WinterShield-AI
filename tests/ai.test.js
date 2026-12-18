import { test, expect, vi } from "vitest";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { bedrock, runtimeOptions } from "../backend/src/providers/bedrock.provider.js";
import { gemini } from "../backend/src/providers/gemini.provider.js";
import { runAgent } from "../backend/src/agents/agentGraph.js";
import { journeyTools, specs } from "../backend/src/agents/journeyTools.js";
import { aiConfig } from "../backend/src/config/ai.js";
import { analyzeJourney } from "../backend/src/engine/journeyOrchestrator.js";
import { input, options } from "../backend/scripts/fixtures/journey.js";

const report = await analyzeJourney(input, options);
const snapshot = { report, expiresAt: "2026-12-20T10:00:00.000Z" };
const active = report.selectedWindow;
const config = aiConfig({});
const request = { system: "test", prompt: "test", tools: specs };
const status = { name: "get_data_status", args: {}, id: "abc" };
const summary = { name: "get_trip_summary", args: {}, id: "def" };
const reply = (id = "summary") => ({ calls: [], text: JSON.stringify({ answer: "Forecasts can vary.", evidenceIds: [id] }) });
const mock = (...steps) => ({ name: "bedrock", model: "mock", invoke: vi.fn(async () => {
  const step = steps.shift();
  if (step instanceof Error) throw step;
  return step;
}) });
const run = (client, overrides = {}) => runAgent({ config, active, snapshot, providers: [client], question: "Compare", ...overrides });

test.each([true, false])("SDK chooses bearer locally and role signing on Lambda, local=%s", async local => {
  let correct = false;
  const env = { AWS_BEARER_TOKEN_BEDROCK: "dummy", AWS_LAMBDA_FUNCTION_NAME: local ? "" : "fixture" };
  const sdk = new BedrockRuntimeClient({
    ...runtimeOptions(config.region, env),
    credentials: { accessKeyId: "dummy", secretAccessKey: "dummy" },
    requestHandler: { async handle(req) {
      const header = Object.entries(req.headers).find(([name]) => name.toLowerCase() === "authorization")?.[1];
      correct = local ? header === "Bearer dummy" : header?.startsWith("AWS4-HMAC-SHA256 ");
      throw Error("offline");
    } },
  });
  await expect(bedrock(config, sdk).invoke(request)).rejects.toThrow("offline");
  expect(correct).toBe(true);
  expect(runtimeOptions(config.region, {})).not.toHaveProperty("credentials");
});

test("Converse keeps tool identifiers, assistant content and tokens", async () => {
  const message = { role: "assistant", content: [{ toolUse: { name: status.name, input: {}, toolUseId: "abc" } }] };
  const send = vi.fn().mockResolvedValueOnce({ output: { message }, stopReason: "tool_use" })
    .mockResolvedValueOnce({ output: { message: { role: "assistant", content: [{ text: "ok" }] } }, stopReason: "end_turn" });
  const client = bedrock(config, { send });
  const first = await client.invoke(request);
  expect(first.calls).toEqual([status]);
  const response = await client.invoke({ ...request, conversation: first.conversation, results: [{ ...status, fact: {} }] });
  expect(response.text).toBe("ok");
  const command = send.mock.calls[1][0].input;
  expect(command.messages[1]).toEqual(message);
  expect(command.messages[2].content[0].toolResult.toolUseId).toBe("abc");
  expect(command.inferenceConfig.maxTokens).toBe(700);
  expect(command.modelId).toBe("amazon.nova-lite-v1:0");
});

test("Gemini preserves thought signatures and function IDs while excluding private thought text", async () => {
  const part = { functionCall: status, thoughtSignature: "fixture" };
  const response = parts => ({ candidates: [{ finishReason: "STOP", content: { role: "model", parts } }] });
  const generateContent = vi.fn().mockResolvedValueOnce(response([part]))
    .mockResolvedValueOnce(response([{ thought: true, text: "private" }, { text: "ok" }]));
  const client = gemini(config, { models: { generateContent } });
  const first = await client.invoke(request);
  expect(first.calls).toEqual([status]);
  const second = await client.invoke({ ...request, conversation: first.conversation, results: [{ ...status, fact: {} }] });
  expect(second.text).toBe("ok");
  const { contents } = generateContent.mock.calls[1][0];
  expect(contents[1].parts[0]).toEqual(part);
  expect(contents[2].parts[0].functionResponse.id).toBe("abc");
});

test("direct answer uses summary without geometry", async () => {
  const client = mock(reply());
  expect((await run(client)).provider).toBe("bedrock");
  expect(client.invoke.mock.calls[0][0].prompt).not.toMatch(/geometry|coordinates|tripId|latitude/);
});
test("parallel tools and a second round return only cited evidence", async () => {
  const client = mock({ calls: [status, summary] }, { calls: [{ name: "compare_departure_windows", args: {} }] }, reply("windows-0-1-2-3-4"));
  const result = await run(client);
  expect(result.toolsUsed).toHaveLength(3);
  expect(result.evidence.map(e => e.id)).toEqual(["windows-0-1-2-3-4"]);
  expect(client.invoke).toHaveBeenCalledTimes(3);
});
test.each([
  ["repeated", [status, status]], ["unknown", [{ name: "fetch", args: {} }]],
  ["cross-trip", [{ ...status, args: { tripId: "another" } }]], ["over budget", [status, summary]],
])("rejects %s calls", async (_, calls) => {
  const result = await run(mock({ calls }), { config: { ...config, calls: 1 + Number(calls[1] === status) } });
  expect(result.provider).toBe("deterministic-fallback");
  expect(result.toolsUsed).toEqual([]);
});
test("round limit terminates", async () => {
  const client = mock({ calls: [status] }, { calls: [summary] });
  expect((await run(client, { config: { ...config, rounds: 1 } })).toolsUsed).toEqual(["Data status"]);
  expect(client.invoke).toHaveBeenCalledTimes(2);
});
test("deadline aborts even a stalled provider", async () => {
  const audit = {};
  await run({ invoke: () => new Promise(() => {}) }, { config: { ...config, timeout: 20 }, audit });
  expect(audit.reason).toBe("timeout");
});
const down = Object.assign(Error(), { status: 503 });
test("technical fallback starts clean with shared tool budget", async () => {
  const first = mock({ calls: [status], conversation: ["private"] }, down);
  const second = { ...mock(reply()), name: "gemini" };
  const result = await run(first, { providers: [first, second] });
  expect(result.provider).toBe("gemini");
  expect(second.invoke.mock.calls[0][0].conversation).toBeNull();
  expect(result.toolsUsed).toEqual(["Data status"]);
});
test("fallback disabled or both unavailable", async () => {
  expect(aiConfig({ GEMINI_API_KEY: "fixture", GEMINI_MODEL: "test" }).fallback).toBe(false);
  for (const providers of [[mock(down)], [mock(down), mock(down)]]) {
    expect((await run(null, { providers })).provider).toBe("deterministic-fallback");
  }
});
test.each([{ blocked: true }, { text: "{", calls: [] }, reply("invented"),
  { text: '{"answer":"Guaranteed safe","evidenceIds":["summary"]}', calls: [] },
  { text: '{"answer":"Visibility 90 m","evidenceIds":["summary"]}', calls: [] },
  { text: '{"answer":"See bad.example","evidenceIds":["summary"]}', calls: [] },
])("invalid response never triggers another provider %#", async first => {
  const spare = mock(reply());
  const result = await run(null, { providers: [mock(first), spare] });
  expect(result.provider).toBe("deterministic-fallback");
  expect(spare.invoke).not.toHaveBeenCalled();
});
test("missing checkpoint and invalid arguments", () => {
  const tools = journeyTools(snapshot, active);
  const name = "get_checkpoint_forecast";
  expect(tools.run({ name, args: { checkpointId: "cp-999" } }).id).toBe("unknown");
  expect(() => tools.run({ name, args: { checkpointId: 1 } })).toThrow();
});
