import { z } from "zod";

export function availableWindow(report, now) {
  return report.rankedAlternatives.find(w => Date.parse(w.departureTimestamp) > now) ?? null;
}

const timestamp = z.iso.datetime();
const definitions = {
  get_trip_summary: ["Selected and preferred forecasts and route totals", z.strictObject({})],
  compare_departure_windows: ["Compare analysed departures. Omit departures for all windows.",
    z.strictObject({ departures: z.array(timestamp).min(1).max(5).optional() })],
  get_checkpoint_forecast: ["Forecast at a checkpoint ID such as cp-0. Defaults to active departure.",
    z.strictObject({ checkpointId: z.string().max(32), departureTimestamp: timestamp.optional() })],
  get_data_status: ["Sources, missing values, regional US AQI by checkpoint and limitations", z.strictObject({
    departureTimestamp: timestamp.optional(),
  })],
};

export const specs = Object.entries(definitions).map(([name, [description, validator]]) => {
  const { $schema, ...schema } = z.toJSONSchema(validator);
  return { name, description, schema };
});

export function authorize({ name, args }) {
  if (!Object.hasOwn(definitions, name)) throw Error("Unauthorized tool");
  return definitions[name][1].parse(args);
}

export const ist = value => new Date(value).toLocaleString("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
}) + " IST";
const reading = (n, unit = "") => n == null ? "unavailable" : n + unit;

export function journeyTools({ report: r, expiresAt }, active, now = Date.now()) {
  const preferred = availableWindow(r, now);
  const windows = r.departureAlternatives;
  const supported = windows.map(w => w.departureTimestamp);
  const missing = { id: "unsupported", supported, label: "Run a new analysis for that departure. Supported windows include " + supported.map(ist).join(", ") + "." };
  function metrics(w) {
    const rank = r.rankedAlternatives.findIndex(x => x.departureTimestamp === w.departureTimestamp) + 1;
    const { departureTimestamp, minimumVisibilityMeters, distanceWeightedAverageVisibilityMeters,
      coveragePercent, rankingReasons, worstVisibilityCheckpointId, completenessStatus } = w;
    return { departureTimestamp, minimumVisibilityMeters, distanceWeightedAverageVisibilityMeters,
      coveragePercent, rankingReasons, worstVisibilityCheckpointId, completenessStatus,
      elapsed: Date.parse(departureTimestamp) <= now, rank: rank || null,
      label: (Date.parse(departureTimestamp) <= now ? "Past · " : "") + ist(departureTimestamp) + " · minimum visibility " + reading(minimumVisibilityMeters, " m") +
        " · coverage " + Number(coveragePercent.toFixed(1)) + "%" + (rank ? " · rank " + rank : " · unranked") };
  }
  const points = active.checkpointForecasts;
  const noAir = points.filter(p => p.airQuality?.usAqi == null).map(p => p.checkpointId);
  const summary = {
    id: "summary", origin: r.origin.name, destination: r.destination.name,
    distanceMeters: r.route.distanceMeters, durationSeconds: r.route.durationSeconds,
    checkpointCount: points.length, checkpointIds: points.map(p => p.checkpointId),
    requestedDeparture: r.requestedDeparture, active: metrics(active), supported,
    preferred: preferred ? metrics(preferred) : null,
    regionalUsAqiCount: points.length - noAir.length, label: metrics(active).label,
  };
  const worst = summary.checkpointIds.indexOf(active.worstVisibilityCheckpointId);
  summary.routeLabel = Number((r.route.distanceMeters / 1000).toFixed(2)) + " km · " + Math.round(r.route.durationSeconds / 60) + " min";
  if (worst >= 0) summary.label += " · lowest at checkpoint " + (worst + 1);
  if (summary.preferred) summary.comparisonLabel = summary.label + ". Best remaining " + summary.preferred.label;
  const status = {
    id: "status", sources: Object.fromEntries(Object.entries(r.dataSources).map(([k, v]) =>
      [k, { provider: v.provider, retrievedAt: v.retrievedAt }])),
    expiresAt, etaMethod: r.route.etaEstimationMethod, limitations: r.limitations,
    completeness: active.completenessStatus, missingRegionalUsAqi: noAir,
    missingVisibility: points.filter(p => p.visibilityMeters == null).map(p => p.checkpointId),
    label: "Visibility available at " + active.knownCheckpointCount + "/" + points.length +
      " checkpoints. Regional US AQI available at " + summary.regionalUsAqiCount + "/" + points.length + ".",
  };
  function run(call) {
    const args = authorize(call);
    switch (call.name) {
      case "get_trip_summary": return summary;
      case "get_data_status": {
        const w = args.departureTimestamp ? windows.find(x => x.departureTimestamp === args.departureTimestamp) : active;
        if (!w) return missing;
        const readings = w.checkpointForecasts.map((p, index) => ({
          checkpoint: index + 1, usAqi: p.airQuality?.usAqi ?? null,
        }));
        if (args.departureTimestamp) return {
          id: "aqi-" + windows.indexOf(w), departureTimestamp: w.departureTimestamp, readings,
          label: readings.map(p => "Checkpoint " + p.checkpoint + " · " + reading(p.usAqi)).join(" / "),
        };
        return { ...status, departureTimestamp: w.departureTimestamp, readings };
      }
      case "compare_departure_windows": {
        const times = args.departures || supported;
        if (times.some(t => !supported.includes(t))) return missing;
        const rows = windows.filter(w => times.includes(w.departureTimestamp)).map(metrics);
        return { id: "windows-" + rows.map(w => supported.indexOf(w.departureTimestamp)).join("-"),
          windows: rows, label: rows.map(w => w.label).join(" / ") };
      }
      case "get_checkpoint_forecast": {
        const w = args.departureTimestamp ? windows.find(x => x.departureTimestamp === args.departureTimestamp) : active;
        if (!w) return missing;
        const i = r.checkpoints.findIndex(p => p.checkpointId === args.checkpointId);
        if (i < 0) return { id: "unknown", label: "Checkpoint unavailable in this report." };
        const p = w.checkpointForecasts[i];
        const usAqi = p.airQuality?.usAqi ?? null;
        return { id: "forecast-" + windows.indexOf(w) + "-" + i, checkpointId: p.checkpointId,
          departureTimestamp: w.departureTimestamp, estimatedArrival: p.estimatedArrival,
          distanceMeters: r.checkpoints[i].distanceFromOriginMeters, visibilityMeters: p.visibilityMeters,
          temperatureCelsius: p.weatherContext?.temperatureCelsius ?? null,
          relativeHumidity: p.weatherContext?.relativeHumidity ?? null, weatherCode: p.weatherContext?.weatherCode ?? null,
          regionalUsAqi: usAqi, dataStatus: p.dataStatus, airStatus: p.airQuality?.dataStatus,
          label: "Checkpoint " + (i + 1) + " · ETA " + ist(p.estimatedArrival) + " · visibility " +
            reading(p.visibilityMeters, " m") + " · regional US AQI " + reading(usAqi) };
      }
    }
  }
  return { summary, status, run };
}
