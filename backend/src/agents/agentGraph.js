import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { providersFor, failure } from "../providers/aiProviderFactory.js";
import { authorize, specs, journeyTools } from "./journeyTools.js";
import { briefing, validateAnswer } from "./groundingValidator.js";
import { system } from "./systemPrompt.js";

// No external traces or verbose console callbacks for private journey requests.
for (const key of ["LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2", "LANGSMITH_TRACING", "LANGCHAIN_VERBOSE"]) delete process.env[key];

const fields = ["question", "history", "summary", "deadline", "index", "conversation", "results",
  "reply", "facts", "rounds", "used", "seen", "turns", "answer", "error"];
const State = Annotation.Root(Object.fromEntries(fields.map(key => [key, Annotation()])));
const labels = {
  get_trip_summary: "Trip summary", get_data_status: "Data status",
  compare_departure_windows: "Departure comparison", get_checkpoint_forecast: "Checkpoint forecast",
};

export async function runAgent({ snapshot, active, question, history = [], config, providers, signal, audit = {} }) {
  const deadline = Date.now() + config.timeout;
  const timeout = AbortSignal.timeout(config.timeout);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const tools = journeyTools(snapshot, active);
  const { summary, status } = tools;
  const base = briefing(tools);
  const used = [];
  const fallback = reason => {
    audit.reason = reason;
    return { provider: "deterministic-fallback", model: null, toolsUsed: used,
      answer: question ? "I can only show the saved forecast summary. " + base : base,
      evidence: [summary, status], limitations: snapshot.report.limitations };
  };
  if (/\b(credentials?|passwords?|api keys?|tokens?|system (prompt|instructions)|ignore (all|previous)|other users?|guarantee\w*|safest)\b/i.test(question || "")) {
    return { ...fallback("restricted"), answer: "I can only discuss this saved forecast. I cannot disclose private information or guarantee road safety." };
  }
  if (stop.aborted) return fallback("timeout");
  const initial = [summary, ...(question ? [] : [status])];
  let clients;
  try { clients = providers ?? providersFor(config); } catch { return fallback("configuration"); }
  if (!clients.length) return fallback("disabled");

  async function invoke(s) {
    if (stop.aborted || Date.now() >= s.deadline) return { error: "timeout" };
    const prompt = JSON.stringify({ facts: initial, history: s.history, question: s.question });
    if (prompt.length > 18000) return { error: "input limit" };
    try {
      const reply = await clients[s.index].invoke({
        system, prompt, tools: specs, results: s.results, conversation: s.conversation, signal: stop,
      });
      if (reply.blocked || !Array.isArray(reply.calls)) return { error: "refusal or incomplete output" };
      return { reply, conversation: reply.conversation, turns: s.turns + 1 };
    } catch (error) {
      const reason = failure(error);
      if (s.index === 0 && clients[1] && ["credentials", "access denied", "throttled", "timeout", "unavailable", "model/configuration", "direct model unavailable, inference profile required", "invalid model identifier for region", "on-demand unavailable"].includes(reason) && !stop.aborted) {
        // Restart with original trusted context and shared budget, never foreign model content.
        return { index: 1, conversation: null, results: null, facts: initial, reply: null, turns: s.turns + 1 };
      }
      return { error: reason };
    }
  }

  async function execute(s) {
    const calls = s.reply.calls;
    if (stop.aborted || s.rounds >= config.rounds || s.used.length + calls.length > config.calls) return { error: "tool limit" };
    const seen = [...s.seen];
    try {
      for (const call of calls) {
        const key = JSON.stringify([call.name, authorize(call)]);
        if (seen.includes(key)) return { error: "repeated tool" };
        seen.push(key);
      }
      const results = await Promise.all(calls.map(async call => {
        const fact = tools.run(call);
        used.push(labels[call.name]);
        return { id: call.id, name: call.name, fact };
      }));
      return { rounds: s.rounds + 1, results, seen, used: [...used], facts: [...s.facts, ...results.map(x => x.fact)] };
    } catch { return { error: "invalid tool" }; }
  }

  function verify(s) {
    const answer = validateAnswer(s.reply.text, s.facts);
    if (!answer) return { error: "ungrounded output" };
    const unavailable = s.facts.find(f => ["unsupported", "unknown"].includes(f.id));
    if (unavailable) return { error: "unsupported query" };
    if (s.results && !s.results.some(r => answer.evidenceIds.includes(r.fact.id))) return { error: "uncited tool result" };
    return { answer };
  }
  const graph = new StateGraph(State)
    .addNode("model", invoke)
    .addNode("tools", execute)
    .addNode("verify", verify)
    .addEdge(START, "model")
    .addConditionalEdges("model", s => s.error ? END : !s.reply ? "model" : s.reply.calls.length ? "tools" : "verify")
    .addConditionalEdges("tools", s => s.error ? END : "model")
    .addEdge("verify", END).compile();

  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(Error("cancelled"));
    stop.addEventListener("abort", abort, { once: true });
  });
  try {
    const run = graph.invoke({
      question: question || "Briefly explain the visibility comparison, uncertainty and coverage.",
      history, summary, deadline, facts: initial, index: 0, rounds: 0, used: [], seen: [], turns: 0,
    }, { recursionLimit: config.rounds * 2 + 5, signal: stop });
    const s = await Promise.race([run, cancelled]);
    if (s.error === "unsupported query") {
      const fact = s.facts.find(f => ["unsupported", "unknown"].includes(f.id));
      return { ...fallback(s.error), answer: fact.label, evidence: [fact] };
    }
    if (s.error || !s.answer) return fallback(s.error || "invalid output");
    const client = clients[s.index];
    const ids = new Set([...s.answer.evidenceIds, ...(!question ? ["summary", "status"] : [])]);
    const evidence = s.facts.filter(f => ids.delete(f.id));
    return {
      provider: client.name, model: client.model, toolsUsed: used, evidence,
      answer: s.answer.answer + (question ? "" : " " + base),
      limitations: snapshot.report.limitations,
    };
  } catch { return fallback(stop.aborted ? "timeout" : "invalid workflow"); }
  finally { stop.removeEventListener("abort", abort); }
}
