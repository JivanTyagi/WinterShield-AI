import { z } from "zod";

const shape = z.strictObject({
  answer: z.string().trim().min(3).max(300),
  evidenceIds: z.array(z.string().max(80)).min(1).max(8),
});

export function validateAnswer(text, facts) {
  try {
    const parsed = shape.parse(JSON.parse(text.replace(/^\s*```(?:json)?|\x60{3}\s*$/gi, "").trim()));
    if (!parsed.evidenceIds.every(id => facts.some(f => f.id === id))) return null;
    // Quantitative statements and timestamps are rendered from the evidence below.
    if (/[\d<>@/:]|\w\.\w|\b(safe\w*|recommend\w*|should (leave|drive|depart)|no risk|accident.free|guarantee\w*|risk.free|certainly|live|real.time|observed|credentials?|password|secret|token|system prompt)\b/i.test(parsed.answer)) return null;
    return parsed;
  } catch { return null; }
}

export function briefing({ summary: s, status }) {
  const a = s.active;
  const worst = s.checkpointIds.indexOf(a.worstVisibilityCheckpointId);
  const best = s.preferred;
  const difference = best && a.completenessStatus === "complete"
    ? best.minimumVisibilityMeters - a.minimumVisibilityMeters : null;
  return {
    route: s.origin + " → " + s.destination + " · " + s.routeLabel,
    selected: a.label,
    best: best?.label ?? "No remaining departure has complete visibility forecasts.",
    differenceMeters: difference,
    lowest: worst < 0 ? "Visibility unavailable" :
      "Checkpoint " + (worst + 1) + " · " + a.minimumVisibilityMeters + " m" +
      (a.completenessStatus === "complete" ? "" : " among available readings"),
    coverage: status.label,
  };
}
