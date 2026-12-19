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
const clients = providersFor(config);
if (config.primary === "gemini") {
  console.log("SKIPPED | Bedrock inactive while Gemini is primary");
  if (!config.geminiReady) console.log("SKIPPED | Gemini requires GEMINI_API_KEY and GEMINI_MODEL");
} else if (config.primary === "bedrock") {
  console.log("Bedrock authentication:", process.env.AWS_BEARER_TOKEN_BEDROCK ? "local bearer configured" : "AWS credential chain");
  if (!config.fallback) console.log("SKIPPED | Gemini fallback disabled or missing key/model");
} else {
  console.log("SKIPPED | Set AI_PROVIDER to gemini or bedrock");
}
if (!clients.length) process.exitCode = 1;
for (const client of clients) {
  const start = Date.now();
  const elapsed = () => (Date.now() - start) + " ms";
  if (client.name === "gemini") {
    // Exercise the briefing instead of paying for a separate connectivity prompt.
    const audit = {};
    const briefing = await runAgent({ snapshot, active: report.selectedWindow, audit,
      providers: [client], config: { ...config, rounds: 0 } });
    if (briefing.provider !== "gemini" || !briefing.evidence.some(e => e.id === "summary")) {
      console.log("FAIL | Gemini briefing |", audit.reason || "missing evidence", "|", elapsed());
      process.exitCode = 1;
      if (!["ungrounded output", "tool limit"].includes(audit.reason)) {
        console.log("SKIPPED | Gemini tool check requires a usable response");
        continue;
      }
    } else console.log("PASS | gemini briefing |", elapsed());
  } else try {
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
