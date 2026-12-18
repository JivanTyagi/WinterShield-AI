import { ListOrdered } from "lucide-react";
import { km, number, stamp, visibility } from "../../utils/format";

export default function Timeline({ points, active, selected, select }) {
  return <section className="panel block-panel">
    <h2><ListOrdered/>Checkpoints · {stamp(active.departureTimestamp)} IST</h2>
    <div className="scroll-table" tabIndex={0} role="region" aria-label="Checkpoint details">
      <table>
        <thead><tr>{["Location", "Distance", "Est. arrival · IST", "Visibility", "Temp.", "US AQI", "PM2.5", "PM10", "Visibility status"].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{points.map((p, i) => <tr key={p.checkpointId} data-selected={selected === i}>
          <td><button className="link" aria-pressed={selected === i} onClick={() => select(i)}>{p.name}</button></td>
          <td>{km(p.distanceFromOriginMeters)}</td><td>{stamp(p.estimatedArrival)}</td>
          <td>{visibility(p.visibilityMeters)}</td><td>{number(p.weatherContext?.temperatureCelsius, " °C")}</td>
          <td>{number(p.airQuality?.usAqi)}</td><td>{number(p.airQuality?.pm2_5)}</td><td>{number(p.airQuality?.pm10)}</td>
          <td>{p.dataStatus}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="small">Choose a location to highlight it on the map. PM2.5 and PM10 in µg/m³.</p>
  </section>;
}
