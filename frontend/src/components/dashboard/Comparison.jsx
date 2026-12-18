import { ChartNoAxesColumn, Sparkle } from "lucide-react";
import { number, stamp, visibility } from "../../utils/format";

function Insight({ report }) {
  const { preferredWindow: best, selectedWindow: requested } = report;
  if (!best) return <div className="notice warning">No window has complete visibility forecasts. A comparison is unavailable.</div>;
  const reason = best.rankingReasons?.find(text => text.includes(" compared with "));
  const [why, compared] = reason?.split(" compared with ") ?? [];
  const diff = requested.eligibleForRanking ? best.minimumVisibilityMeters - requested.minimumVisibilityMeters : null;
  return <div className="insight">
    <b><Sparkle size={16}/> Most favourable forecast visibility</b>
    <strong>{stamp(best.departureTimestamp)} IST</strong>
    <p>Minimum {visibility(best.minimumVisibilityMeters)}. {diff === null ? "Requested coverage is incomplete." :
      best.departureTimestamp === requested.departureTimestamp ? "Your requested departure ranks first." :
      diff === 0 ? "Same minimum as requested." : visibility(diff) + " above your requested minimum."}</p>
    <p>{why ? why + " than " + stamp(compared) + " IST." : "Only one departure has full visibility coverage."}</p>
  </div>;
}

export default function Comparison({ report, departure, choose }) {
  const rank = new Map(report.rankedAlternatives.map((w, i) => [w.departureTimestamp, i + 1]));
  return <section className="panel comparison">
    <h2><ChartNoAxesColumn/>Departure comparison</h2>
    <Insight report={report}/>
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
            <span>{stamp(key)}{key === report.requestedDeparture && <small>Requested</small>}</span>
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
