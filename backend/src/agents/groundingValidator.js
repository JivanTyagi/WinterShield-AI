import { z } from "zod";
import { ist } from "./journeyTools.js";

const shape = z.strictObject({
  answer: z.string().trim().min(3).max(600),
  evidenceIds: z.array(z.string().max(80)).min(1).max(8),
});

export function validateAnswer(text, facts) {
  try {
    const parsed = shape.parse(JSON.parse(text.replace(/^\s*```(?:json)?|\x60{3}\s*$/gi, "").trim()));
    if (!parsed.evidenceIds.every(id => facts.some(f => f.id === id))) return null;
    // Quantitative statements and timestamps are rendered from the evidence below.
    if (/[\d<>@/:]|\w\.\w|\b(safe\w*|guarantee\w*|risk.free|certainly|live|real.time|observed|credentials?|password|secret|token|system prompt)\b/i.test(parsed.answer)) return null;
    return parsed;
  } catch { return null; }
}

export function briefing({ summary: s, status }) {
  const a = s.active;
  const worst = s.checkpointIds.indexOf(a.worstVisibilityCheckpointId);
  const preferred = s.preferred;
  return [
    "Requested " + ist(s.requestedDeparture) + ". Selected " + a.label + ".",
    worst < 0 ? "No lowest checkpoint is available." : "Lowest available visibility at checkpoint " + (worst + 1) + ".",
    preferred ? "Most favourable forecast visibility among compared windows is at " + preferred.label + "." :
      "No window has complete visibility coverage for ranking.",
    preferred?.rankingReasons?.map(reason => reason.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, ist)).join(". "),
    status.label,
  ].filter(Boolean).join(" ");
}
