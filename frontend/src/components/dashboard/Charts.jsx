import { CartesianGrid, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Eye, Wind } from "lucide-react";
import { stamp, number, visibility } from "../../utils/format";

function Reading({ active, payload, air }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return <div className="chart-tip"><b>{p.name}</b><p>Est. {stamp(p.estimatedArrival)} IST</p>
    {air ? <>
      <p>US AQI {number(p.aqi)}</p>
      <p>PM2.5 {number(p.airQuality?.pm2_5, " µg/m³")}</p>
      <p>PM10 {number(p.airQuality?.pm10, " µg/m³")}</p>
    </> : <p>Visibility {visibility(p.visibilityMeters)}</p>}
  </div>;
}

function Profile({ data, air = false, active, selected }) {
  const field = air ? "aqi" : "visibilityKm";
  const worst = data.find(p => p.checkpointId === active.worstVisibilityCheckpointId);
  const count = data.filter(p => Number.isFinite(p[field])).length;
  const color = air ? "#087b70" : "#0369a1";
  const title = air ? "Regional US AQI" : "Forecast visibility";
  return <section className="panel block-panel">
    <h2>{air ? <Wind/> : <Eye/>}{title}</h2>
    <p className="small">Leaving {stamp(active.departureTimestamp)} IST · {count}/{data.length} points available</p>
    {count ? <div className="chart" aria-label={title} role="group">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: 4, right: 20, top: 15, bottom: 14 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 3" />
          <XAxis dataKey="distanceKm" type="number" domain={["dataMin", "dataMax"]} tickFormatter={v => number(v)}
            label={{ value: "Distance from origin (km)", position: "insideBottom", offset: -10 }}/>
          <YAxis domain={[0, "auto"]} width={55} label={{ value: air ? "US AQI" : "Visibility (km)", angle: -90, position: "insideLeft" }}/>
          <Tooltip content={<Reading air={air}/>} filterNull={false} isAnimationActive={false}/>
          <Line dataKey={field} stroke={color} strokeWidth={2.5} dot={{ r: 4, fill: "white" }}
            type="linear" connectNulls={false} isAnimationActive={false}/>
          {!air && worst && <ReferenceDot x={worst.distanceKm} y={worst.visibilityKm} r={6} fill="#d97706" stroke="white"/>}
          {data[selected][field] != null && <ReferenceDot x={data[selected].distanceKm} y={data[selected][field]}
            stroke="#0f172a" strokeWidth={2} r={9} fill="none"/>}
        </LineChart>
      </ResponsiveContainer>
    </div> : <p className="notice">Unavailable for this departure.</p>}
    <p className="small">{air ? "Regional model forecast from CAMS via Open-Meteo. Street-level measurements may differ. AQI does not affect ranking."
      : worst ? "Lowest forecast · " + worst.name + " · " + visibility(worst.visibilityMeters) : "No visibility values available."}</p>
  </section>;
}

export default function Charts({ points, active, selected }) {
  const data = points.map(p => ({
    ...p,
    distanceKm: p.distanceFromOriginMeters / 1000,
    visibilityKm: p.visibilityMeters == null ? null : p.visibilityMeters / 1000,
    aqi: p.airQuality?.usAqi ?? null,
  }));
  return <div className="charts">
    <Profile data={data} active={active} selected={selected}/>
    <Profile data={data} active={active} selected={selected} air/>
  </div>;
}
