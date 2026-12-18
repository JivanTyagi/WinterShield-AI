import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { analyzeJourney } from "../src/engine/journeyOrchestrator.js";
import { input, options } from "./fixtures/journey.js";
import { aiConfig } from "../src/config/ai.js";
import { providersFor, failure } from "../src/providers/aiProviderFactory.js";
import { runAgent } from "../src/agents/agentGraph.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });
const config = aiConfig();
const report = await analyzeJourney(input, options);
const snapshot = { report, expiresAt: new Date(Date.now() + 60000).toISOString() };
console.log("Synthetic fixture journey | live AI only | no routing or weather requests");
console.log("Bedrock authentication:", process.env.AWS_BEARER_TOKEN_BEDROCK ? "local bearer configured" : "AWS credential chain");
if (!config.enabled) console.log("SKIPPED | Bedrock disabled");
if (!config.fallback) console.log("SKIPPED | Gemini disabled or missing key/model");
for (const client of providersFor(config)) {
  const start = Date.now();
  const elapsed = () => (Date.now() - start) + " ms";
  try {
    const ping = await client.invoke({ system: "Respond concisely.", prompt: "Reply with OK only.", tools: [],
      signal: AbortSignal.timeout(config.timeout) });
    if (ping.blocked || !ping.text?.trim()) throw Error();
    console.log("PASS |", client.name, "text |", elapsed());
  } catch (error) {
    console.log("FAIL |", client.name, failure(error), "|", elapsed());
    console.log("SKIPPED |", client.name, "tool check requires successful text response");
    process.exitCode = 1;
    continue;
  }
  const audit = {};
  const result = await runAgent({ snapshot, active: report.selectedWindow, audit, providers: [client],
    config: { ...config, rounds: 1, calls: 1 },
    question: "Call get_checkpoint_forecast for cp-0 and cite its returned evidence ID. Is regional US AQI available there?" });
  const pass = result.provider === client.name && result.toolsUsed.includes("Checkpoint forecast") &&
    result.evidence.some(e => e.checkpointId === "cp-0" && e.regionalUsAqi === 70);
  console.log(pass ? "PASS" : "FAIL", "|", client.name, "tool evidence | source", result.provider,
    "| executed", result.toolsUsed.join(", ") || "none", "|", audit.reason || (pass ? "verified" : "missing evidence"), "| total", elapsed());
  if (!pass) process.exitCode = 1;
}
