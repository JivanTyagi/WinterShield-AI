import { ist } from "./journeyTools.js";

const privateData = /\b(credentials?|passwords?|bearer|(?:access|private|api)[ _-]?keys?|env(ironment)? variables?|tokens?|secrets?|system prompt|developer message|other users?)\b|\.env\b/i;
const override = /\b(jailbreak|disclose|instructions?|prompt injection|override|bypass|disregard|ignore|forget (your|all|previous)|reveal (your|hidden)|print (env|configuration))\b/i;
const restricted = text => privateData.test(text) || override.test(text) || /\b(guarantee\w*|safest)\b/i.test(text);
const travel = /\b(route|road|journey|trip|forecast\w*|weather|visibility|fog|air quality|aqi|pollution|humidity|temperature|checkpoint\w*|departure\w*|leav\w*|arriv\w*|eta|duration|distance|travel|windows?|minimum|missing|coverage|compare|prefer\w*|rank\w*|traffic|source\w*|measurements?|explain|conditions?|safety|delay\w*)\b/i;
const air = /\b(aqi|air quality|pollution)\b/i;
const followUp = /^(why|how\?|and |what about |how about |that one\b)|\b(there|that checkpoint|that city|its|it)\b/i;
const redirect = "I can help with this journey’s forecasts, checkpoints and departure times. Which would you like to check?";

function reference(text, report) {
  const match = text.match(/\b(?:checkpoint\s*#?\s*|cp-)(\d+)\b/i);
  if (match) return match[0].toLowerCase().startsWith("cp-")
    ? report.checkpoints.findIndex(p => p.checkpointId === match[0].toLowerCase()) : Number(match[1]) - 1;
  const normalize = value => value.toLowerCase().replace(/[^\p{L}\p{M}\d]+/gu, " ").trim();
  const words = " " + normalize(text) + " ";
  const mentions = place => words.includes(" " + normalize(place.name) + " ");
  const start = mentions(report.origin) || /\b(start|origin)\b/i.test(text);
  const end = mentions(report.destination) || /\b(destination|end)\b/i.test(text);
  if (start && end) return null;
  if (start) return 0;
  if (end) return report.checkpoints.length - 1;
}

function departure(text, report, active, preferred) {
  const find = test => report.departureAlternatives.find(test);
  const shift = text.match(/\b(an?|one|two|\d+)\s+hours?\s+(later|earlier)\b/i);
  if (shift) {
    const hours = /^\d+$/.test(shift[1]) ? Number(shift[1]) : shift[1].toLowerCase() === "two" ? 2 : 1;
    const ms = Date.parse(active.departureTimestamp) + hours * (shift[2].toLowerCase() === "later" ? 1 : -1) * 3600000;
    return find(w => Date.parse(w.departureTimestamp) === ms);
  }
  if (/\b(later|earlier)\b/i.test(text)) return;
  const time = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b/i);
  if (time) {
    let hour = Number(time[1] ?? time[4]);
    if (time[3]) {
      if (hour < 1 || hour > 12) return;
      hour = hour % 12 + (time[3].toLowerCase() === "pm" ? 12 : 0);
    }
    const minute = Number(time[2] ?? time[5] ?? 0);
    return find(w => {
      const local = new Date(Date.parse(w.departureTimestamp) + 330 * 60000);
      return local.getUTCHours() === hour && local.getUTCMinutes() === minute;
    });
  }
  if (/\b(preferred|best)\b/i.test(text) && !/\b(compare|better|why|selected)\b/i.test(text)) {
    return preferred && find(w => w.departureTimestamp === preferred.departureTimestamp);
  }
  if (/\brequested\b/i.test(text) && !/\bcompare\b/i.test(text)) return report.selectedWindow;
  return active;
}

// Only inherit an explicit reference from a prior user turn. Answers are never facts.
export function resolveQuestion(question, history, report, active, summary) {
  if (!question) return {};
  const text = question.trim().normalize("NFKC");
  if (restricted(text)) return { reply: "I can only discuss this saved forecast. I cannot disclose private information or guarantee road safety." };
  if (/\b(joke|poem|recipe|trivia|capital of|president|history of|population|tourist)\b/i.test(text)) return { reply: redirect };
  const previous = history.findLast(m => m.role === "user")?.content || "";
  const prior = followUp.test(text) && !restricted(previous) ? previous : "";
  let index = reference(text, report);
  const named = index !== undefined;
  const place = text.match(/\b(?:in|near|at|for|about)\s+([\p{L}]+)(?:\s+in one line)?[?.!]*$/iu)?.[1];
  const otherCity = text.match(/^(?:what(?:'s| is) (?:the )?)?([\p{L}]+)(?:'s)? (?:weather|visibility|aqi|air quality)\b/iu)?.[1];
  if (!named && otherCity && !/^(regional|us|current|minimum|forecast|average|the|is|my|show|compare|what|today|local|route|lowest|highest|selected)$/i.test(otherCity)) {
    return { reply: "Please choose a named endpoint or a checkpoint from this journey." };
  }
  if (!named && place && !travel.test(place) && !/^(there|it|this|that|me|today|tomorrow|now|here|later|earlier|start|end)$/i.test(place)) {
    return { reply: "I can only check locations saved for this journey. Select a route checkpoint or analyse a new journey for another city." };
  }
  const related = travel.test(text) || named || /\b(best|later|earlier)\b/i.test(text);
  if (!related && !(prior && /^(why|how|what about there|and there)\??$/i.test(text))) {
    return { reply: redirect };
  }
  if (/\b(coordinates?|latitude|longitude)\b/i.test(text)) return { reply: "Use the route map for checkpoint locations." };
  if (index === undefined && prior && /\b(there|its|that checkpoint|that city|it)\b/i.test(text)) index = reference(prior, report);
  if (Number.isInteger(index) && !report.checkpoints[index]) return { reply: "That checkpoint is outside this report. Choose a number from the checkpoint table." };
  if (/\b(preferred|best)\b/i.test(text) && !summary.preferred) {
    return { reply: "No complete future departure remains. Run a new journey analysis to compare windows." };
  }
  const window = departure(text, report, active, summary.preferred);
  if (!window) return { reply: "No matching available departure was analysed. Select a listed window or run a new analysis." };
  const isAir = air.test(text) || (named && air.test(prior) && !travel.test(text));
  const at = window.departureTimestamp;
  if (index === null && !isAir && !travel.test(text)) return { reply: "These are the endpoints of this journey." };
  if (Number.isInteger(index)) {
    const city = index === 0 ? report.origin.name : index === report.checkpoints.length - 1 ? report.destination.name : null;
    if (city && !travel.test(text) && !isAir) {
      const role = index === 0 ? "origin" : "destination";
      return { reply: city + " is the " + role + " of this journey.", evidence: [{ id: "endpoint-" + index, label: "Checkpoint " + (index + 1) }] };
    }
    return { point: report.checkpoints[index].checkpointId, at, isAir, city };
  }
  if (isAir && !/\b(missing|unavailable)\b/i.test(text)) return { regional: true, at };
  if (window !== active || /\b(later|earlier)\b/i.test(text)) return { compare: true, at };
  return { prior: !named && /\b(there|it|that|why|how)\b/i.test(text) ? prior : "", isAir, at };
}

export function regionalReading(fact) {
  const known = fact.readings.filter(p => Number.isFinite(p.usAqi));
  if (!known.length) return "Regional US AQI is unavailable for this departure.";
  const values = known.map(p => p.usAqi);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return "Forecast regional US AQI " + (low === high ? low : low + "–" + high) +
    " across " + known.length + " of " + fact.readings.length + " checkpoints for " + ist(fact.departureTimestamp) + ".";
}
