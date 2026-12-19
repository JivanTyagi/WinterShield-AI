import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { providersFor, failure } from "../providers/aiProviderFactory.js";
import { authorize, specs, journeyTools } from "./journeyTools.js";
import { briefing, validateAnswer } from "./groundingValidator.js";
import { resolveQuestion, regionalReading } from "./question.js";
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

export async function runAgent({ snapshot, active, question, history = [], config, providers, signal, now = Date.now(), audit = {} }) {
  const deadline = Date.now() + config.timeout;
  const timeout = AbortSignal.timeout(config.timeout);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const tools = journeyTools(snapshot, active, now);
  const { summary, status } = tools;
  const target = resolveQuestion(question, history, snapshot.report, active, summary);
  const used = [];
  const sections = question ? null : briefing(tools);
  const details = sections ? { sections } : {};
  const saved = (answer, evidence = []) => ({
    provider: "deterministic-fallback", model: null, toolsUsed: used,
    answer, evidence, limitations: snapshot.report.limitations, ...details,
  });
  function read(name, args) {
    const fact = tools.run({ name, args });
    used.push(labels[name]);
    return fact;
  }
  if (stop.aborted) return saved("The request was cancelled. Please try again.");
  if (target.reply) return saved(target.reply, target.evidence);
  function regionalAnswer() {
    const fact = read("get_data_status", { departureTimestamp: target.at });
    return saved(regionalReading(fact), [fact]);
  }
  if (target.regional) return regionalAnswer();
  if (target.compare) {
    const departures = [...new Set([active.departureTimestamp, target.at])];
    const fact = read("compare_departure_windows", { departures });
    return saved("Here are the saved visibility forecasts for those departure times.", [fact]);
  }
  const pointArgs = target.point && { checkpointId: target.point, departureTimestamp: target.at };
  let pointFact;
  function fallback(reason) {
    audit.reason = reason;
    if (sections) return saved(sections.route + ". " + sections.selected, [summary, status]);
    if (pointArgs && !pointFact && used.length < config.calls && !stop.aborted) {
      pointFact = read("get_checkpoint_forecast", pointArgs);
    }
    if (pointFact) {
      const place = target.city ?? "checkpoint " + (summary.checkpointIds.indexOf(pointFact.checkpointId) + 1);
      const answer = target.isAir ? "Forecast regional US AQI at " + place + " is " + (pointFact.regionalUsAqi ?? "unavailable") + "."
        : "Saved forecast for " + place + ".";
      return saved(answer, [pointFact]);
    }
    if (target.isAir && used.length < config.calls && !stop.aborted) return regionalAnswer();
    if (/missing|coverage/i.test(question)) return saved("Here’s the forecast coverage for your selected window.", [status]);
    if (/prefer|compared?|departure/i.test(question)) {
      return saved(summary.preferred ? "Best remaining complete forecast shown below." : "No complete future window remains.",
        [{ ...summary, label: summary.comparisonLabel ?? summary.label }]);
    }
    if (/lowest|minimum/i.test(question)) return saved(briefing(tools).lowest, [summary]);
    return saved("I couldn’t verify an answer. Try asking about a checkpoint or departure time.");
  }
  const initial = [summary, ...(question ? [] : [status])];
  let clients;
  try { clients = providers ?? providersFor(config); } catch { return fallback("configuration"); }
  if (!clients.length) return fallback("disabled");

  async function invoke(s) {
    if (stop.aborted || Date.now() >= s.deadline) return { error: "timeout" };
    const prompt = JSON.stringify({ facts: initial, target: pointArgs, previousQuestion: s.history, question: s.question });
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
        const args = authorize(call);
        if (pointArgs && (call.name !== "get_checkpoint_forecast" || args.checkpointId !== target.point ||
            (args.departureTimestamp ?? active.departureTimestamp) !== target.at)) return { error: "wrong checkpoint" };
        const key = JSON.stringify([call.name, args]);
        if (seen.includes(key)) return { error: "repeated tool" };
        seen.push(key);
      }
      const results = await Promise.all(calls.map(async call => {
        const fact = read(call.name, call.args);
        if (pointArgs) pointFact = fact;
        return { id: call.id, name: call.name, fact };
      }));
      return { rounds: s.rounds + 1, results, seen, used: [...used], facts: [...s.facts, ...results.map(x => x.fact)] };
    } catch { return { error: "invalid tool" }; }
  }

  function verify(s) {
    const answer = validateAnswer(s.reply.text, s.facts);
    if (answer && history.some(m => m.role === "assistant" && m.content.trim().toLowerCase() === answer.answer.toLowerCase())) {
      return { error: "repeated answer" };
    }
    if (answer && pointArgs && target.city) {
      const other = target.city === summary.origin ? summary.destination : summary.origin;
      if (answer.answer.toLowerCase().includes(other.toLowerCase())) return { error: "wrong endpoint" };
    }
    if (pointArgs && (!pointFact || !answer?.evidenceIds.includes(pointFact.id))) return { error: "missing checkpoint" };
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
      history: target.prior || null, summary, deadline, facts: initial, index: 0, rounds: 0, used: [], seen: [], turns: 0,
    }, { recursionLimit: config.rounds * 2 + 5, signal: stop });
    const s = await Promise.race([run, cancelled]);
    if (s.error === "unsupported query") {
      const fact = s.facts.find(f => ["unsupported", "unknown"].includes(f.id));
      return { ...fallback(s.error), answer: fact.label, evidence: [fact] };
    }
    if (s.error || !s.answer) return fallback(s.error || "invalid output");
    const client = clients[s.index];
    const ids = new Set([...s.answer.evidenceIds, ...(!question ? ["summary", "status"] : [])]);
    const evidence = s.facts.filter(f => ids.delete(f.id) && (!pointArgs || f.id === pointFact?.id))
      .map(f => ({ ...f }));
    if (target.isAir && !pointArgs) {
      const readings = evidence.find(f => f.readings);
      if (readings) readings.label = regionalReading(readings);
      else if (!evidence.some(f => Object.hasOwn(f, "regionalUsAqi"))) return fallback("missing AQI citation");
    }
    if (pointArgs && target.city) evidence[0].label = target.city + " · " + evidence[0].label;
    if (question && /distance|duration/i.test(question)) {
      const item = evidence.find(f => f.id === "summary");
      if (item) item.label = summary.routeLabel;
    }
    if (question && /prefer|compare|departure/i.test(question) && summary.comparisonLabel) {
      const item = evidence.find(f => f.id === "summary");
      if (item) item.label = summary.comparisonLabel;
    }
    return {
      provider: client.name, model: client.model, toolsUsed: used, evidence,
      answer: sections ? s.answer.answer + " " + sections.selected : s.answer.answer,
      ...details, ...(sections && { explanation: s.answer.answer }),
      limitations: snapshot.report.limitations,
    };
  } catch { return fallback(stop.aborted ? "timeout" : "invalid workflow"); }
  finally { stop.removeEventListener("abort", abort); }
}
