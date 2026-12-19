import JourneyAssistant from "../ai/JourneyAssistant";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Clock3, Eye, MapPinned, Route, Timer } from "lucide-react";
import { km, duration, stamp, number, visibility } from "../../utils/format";
import Comparison from "./Comparison";
import RouteMap from "./RouteMap";
import Timeline from "./Timeline";
import Sources from "./Sources";

const Charts = lazy(() => import("./Charts"));

function Metric({ icon, label, value }) {
  return <div><span>{icon}{label}</span><strong>{value}</strong></div>;
}

export default function Dashboard({ data, snapshot, edit }) {
  const [departure, setDeparture] = useState(data.requestedDeparture);
  const [selected, setSelected] = useState(0);
  const [now, setNow] = useState(Date.now);
  const next = data.departureAlternatives.map(w => Date.parse(w.departureTimestamp)).find(t => t > now);
  useEffect(() => {
    if (!next) return;
    const refresh = () => setNow(Date.now());
    const timer = setTimeout(refresh, Math.max(0, next - Date.now() + 20));
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [next, now]);
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); window.scrollTo(0, 0); }, []);
  const active = data.departureAlternatives.find(w => w.departureTimestamp === departure);
  const points = data.checkpoints.map((point, i) => ({
    ...point, ...active.checkpointForecasts[i], index: i,
    name: i === 0 ? data.origin.name : i === data.checkpoints.length - 1 ? data.destination.name : "Checkpoint " + (i + 1),
  }));
  const props = { active, points, selected, select: setSelected };
  return <div className="wrap dashboard">
    <div className="between">
      <button className="link" onClick={edit}><ArrowLeft size={16}/>{snapshot ? "Journey planner" : "Edit journey"}</button>
      <span className="small">All times IST · No live traffic</span>
    </div>
    <h1 tabIndex={-1} ref={heading}>{data.origin.name} <ArrowRight/> {data.destination.name}</h1>
    {snapshot && <p className="notice">Saved report from {stamp(data.generatedAt)} IST. Forecasts have not been refreshed.</p>}
    <div className="times">
      <span>Departure <b>{stamp(departure)}</b></span>
      <span>Estimated arrival <b>{stamp(active.estimatedArrivalTimestamp)}</b></span>
      <span>Weather retrieved <b>{stamp(data.dataSources.weather?.retrievedAt)}</b></span>
    </div>
    <div className="panel metrics">
      <Metric icon={<Route/>} label="Road distance" value={km(data.route.distanceMeters)}/>
      <Metric icon={<Timer/>} label="Est. duration" value={duration(data.route.durationSeconds)}/>
      <Metric icon={<MapPinned/>} label="Checkpoints" value={points.length}/>
      <Metric icon={<Eye/>} label="Min. visibility" value={visibility(active.minimumVisibilityMeters)}/>
      <Metric icon={<Clock3/>} label="Visibility coverage" value={number(active.coveragePercent, "%")}/>
    </div>
    {!active.eligibleForRanking && <p role="status" className="notice warning">
      Visibility {active.completenessStatus} · {active.knownCheckpointCount} of {points.length} checkpoints available. This window is unranked.
    </p>}
    <div className="duo">
      <RouteMap {...props} geometry={data.route.geometry}/>
      <Comparison now={now} report={data} departure={departure} choose={setDeparture}/>
    </div>
    <Suspense fallback={<p role="status">Loading forecast charts…</p>}><Charts {...props}/></Suspense>
    <JourneyAssistant key={data.tripId + departure + next} tripId={data.tripId} departure={departure}/>
    <Timeline {...props}/>
    <Sources report={data} active={active}/>
  </div>;
}
