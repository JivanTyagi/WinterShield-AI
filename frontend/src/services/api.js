import { apiOrigin } from "./apiOrigin";
const base = apiOrigin(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD);
const unavailable = "Cannot reach WinterShield. Check your connection and try again.";
const invalid = "The server returned an unexpected response. Please try again.";

async function request(path, signal, body) {
  const timeout = AbortSignal.timeout(32000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response, json;
  try {
    response = await fetch(base + "/api/" + path, {
      signal: combined,
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    json = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new Error("Request timed out. Please try again.");
    throw new Error(response?.ok ? invalid : unavailable);
  }
  if (response.status === 429) {
    if (json?.error?.code === "DAILY_LIMIT") throw new Error("Daily demo limit reached. Try again after midnight UTC.");
    const wait = Number(response.headers.get("Retry-After"));
    throw new Error(wait > 0 ? "Request limit reached. Retry in " + wait + " seconds." : "Too many requests. Try again shortly.");
  }
  if (json?.error?.code === "TRIP_NOT_FOUND") throw new Error("This journey has expired or is unavailable. Analyze it again.");
  if (!response.ok) throw new Error(json?.error?.message || unavailable);
  if (path === "health" && json?.status === "ok") return true;
  if (json?.success !== true || json.data == null) throw new Error(invalid);
  return json.data;
}

export const health = signal => request("health", signal);

function validLocation(city) {
  return typeof city?.name === "string" && Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
    Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

export async function searchCities(query, signal) {
  const matches = await request("locations?q=" + encodeURIComponent(query), signal);
  if (!Array.isArray(matches) || !matches.every(city => validLocation(city) && city.country === "India")) {
    throw new Error(invalid);
  }
  return matches;
}

export async function getTrip(body, signal, id) {
  const report = await request(id ? "trips/" + encodeURIComponent(id) : "trips/analyze", signal, body);
  const { route, checkpoints, departureAlternatives, rankedAlternatives, requestedDeparture } = report;
  const line = route?.geometry;
  if (!report.tripId || !validLocation(report.origin) || !validLocation(report.destination) ||
      !(route?.distanceMeters > 0 && route.durationSeconds > 0) || line?.type !== "LineString" ||
      !Array.isArray(line.coordinates) || line.coordinates.length < 2 ||
      !line.coordinates.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ||
      !Array.isArray(checkpoints) || checkpoints.length < 2 ||
      !checkpoints.every(p => p?.checkpointId && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Number.isFinite(p.distanceFromOriginMeters)) ||
      !Array.isArray(departureAlternatives) || !departureAlternatives.some(w => w?.departureTimestamp === requestedDeparture) ||
      !departureAlternatives.every(w => Number.isFinite(Date.parse(w?.departureTimestamp)) &&
        Array.isArray(w.checkpointForecasts) && w.checkpointForecasts.length === checkpoints.length &&
        w.checkpointForecasts.every((p, i) => p?.checkpointId === checkpoints[i].checkpointId)) ||
      !Array.isArray(rankedAlternatives) || rankedAlternatives.some(w => !w?.departureTimestamp) ||
      report.selectedWindow?.departureTimestamp !== requestedDeparture ||
      !report.dataSources || !report.dataStatus) throw new Error(invalid);
  return report;
}

export async function askJourney(tripId, departure, message, history, signal) {
  const path = "trips/" + encodeURIComponent(tripId) + (message ? "/chat" : "/insight");
  const data = await request(path, signal, {
    activeDepartureTimestamp: departure, ...(message && { message, history }),
  });
  if (data.tripId !== tripId || data.activeDepartureTimestamp !== departure ||
      !["bedrock", "gemini", "deterministic-fallback"].includes(data.provider) ||
      typeof (message ? data.answer : data.summary) !== "string" ||
      !Array.isArray(data.evidence) || !data.evidence.every(e => typeof e?.label === "string") ||
      !Array.isArray(data.limitations) || !data.limitations.every(v => typeof v === "string") ||
      !Array.isArray(data.toolsUsed) || !data.toolsUsed.every(v => typeof v === "string")) throw new Error(invalid);
  return data;
}
