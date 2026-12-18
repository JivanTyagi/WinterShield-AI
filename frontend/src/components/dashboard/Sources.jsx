import { Database } from "lucide-react";
import { stamp, number } from "../../utils/format";

export default function Sources({ report, active }) {
  const { weather, airQuality, route } = report.dataSources;
  return <section className="panel block-panel sources">
    <h2><Database/>Sources & limitations</h2>
    <p>WinterShield compares modelled visibility forecasts along representative road checkpoints. Actual conditions may differ.</p>
    <p>Visibility coverage {number(active.coveragePercent, "%")} · {report.route.etaEstimationMethod === "provider-duration-based" ? "Provider step durations" : "Distance-proportional timing"} · Roughly 25 km spacing, up to 12 points.</p>
    <p>Visibility uses the exact forecast hour or the lower of two adjacent hours. Gaps remain unknown. No live traffic or road safety guarantee.</p>
    {[route, weather, airQuality].map((source, i) => <p key={i}><b>{["Road route", "Weather", "Regional air quality"][i]}</b> · {source?.provider} · {source?.retrievedAt ? "Retrieved " + stamp(source.retrievedAt) + " IST" : "Unavailable"}</p>)}
    <p>Forecasts by <a href="https://open-meteo.com/">Open-Meteo</a> and CAMS ENSEMBLE · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Sampled and aligned to estimated arrivals.</p>
  </section>;
}
