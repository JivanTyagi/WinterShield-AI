import { ChartNoAxesColumn, Sparkle } from "lucide-react";
import { number, stamp, visibility } from "../../utils/format";

function Insight({ best, active }) {
  if (!best) return <div className="notice warning">No remaining window has complete visibility forecasts.</div>;
  const diff = active.eligibleForRanking ? best.minimumVisibilityMeters - active.minimumVisibilityMeters : null;
  return <div className="insight">
    <b><Sparkle size={16}/> Most favourable remaining forecast visibility</b>
    <strong>{stamp(best.departureTimestamp)} IST</strong>
    <p>Minimum {visibility(best.minimumVisibilityMeters)}. {diff === null ? "Selected coverage is incomplete." :
      best.departureTimestamp === active.departureTimestamp ? "Selected window ranks first among remaining departures." :
      diff === 0 ? "Same minimum as selected." : visibility(Math.abs(diff)) +
        (diff > 0 ? " above" : " below") + " your selected minimum."}</p>
    <p>Original ranks include all complete windows at analysis time.</p>
  </div>;
}

export default function Comparison({ report, departure, choose, now = Date.now() }) {
  const rank = new Map(report.rankedAlternatives.map((w, i) => [w.departureTimestamp, i + 1]));
  const best = report.rankedAlternatives.find(w => Date.parse(w.departureTimestamp) > now);
  const active = report.departureAlternatives.find(w => w.departureTimestamp === departure);
  return <section className="panel comparison">
    <h2><ChartNoAxesColumn/>Departure comparison</h2>
    <Insight best={best} active={active}/>
    <p className="small">Select a time to inspect its forecast across the route.</p>
    <div className="choices captions"><span>Time · IST</span><span>Minimum</span><span>Mean*</span><span>Coverage</span><span>Rank</span></div>
    {[true, false].map(eligible => {
      const windows = report.departureAlternatives.filter(w => w.eligibleForRanking === eligible);
      if (!windows.length) return null;
      return <div key={String(eligible)}>
        {!eligible && <p className="small mt-2">Incomplete · unranked</p>}
        {windows.map(w => {
          const key = w.departureTimestamp;
          return <button key={key} className="choices" aria-pressed={departure === key} onClick={() => choose(key)}>
            <span>{stamp(key)}{Date.parse(key) <= now ? <small>Past</small> : key === report.requestedDeparture && <small>Requested</small>}</span>
            <span>{visibility(w.minimumVisibilityMeters)}</span>
            <span>{visibility(w.distanceWeightedAverageVisibilityMeters)}</span>
            <span>{number(w.coveragePercent, "%")}</span>
            <b>{rank.has(key) ? "#" + rank.get(key) : "—"}</b>
          </button>;
        })}
      </div>;
    })}
    <p className="small mt-2">*Distance-weighted average over covered segments.</p>
  </section>;
}
