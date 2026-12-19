import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export async function validateBackend(baseUrl, log = console.log, now = Date.now(), deployment) {
  let failures = 0;
  let partial = false;
  let passed = 0;
  let skipped = 0;

  let details = "";
  async function step(label, run) {
    details = "";
    if (!run) {
      skipped++;
      log("SKIPPED | " + label + " | Prerequisite unavailable");
      return;
    }
    try {
      const result = await run();
      passed++;
      log("PASS | " + label + details);
      return result;
    } catch (error) {
      failures++;
      log("FAIL | " + label + details + " | " + error.message);
    }
  }

  async function request(path, body, expected = 200) {
    const start = performance.now();
    let response;
    try {
      response = await fetch(new URL("/api/" + path, baseUrl), {
        method: body ? "POST" : "GET",
        headers: {
          ...(body && { "Content-Type": "application/json" }),
          ...(deployment?.origin && { Origin: deployment.origin }),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(32000),
      });
    } catch {
      if (deployment) throw new Error("API unreachable or timed out");
      throw new Error("Check BACKEND_BASE_URL and start the backend with npm run dev.");
    }
    const json = await response.json().catch(() => null);
    if (deployment) details = " | HTTP " + response.status + " | " + Math.round(performance.now() - start) + " ms";
    if (deployment?.origin) check(response.headers.get("access-control-allow-origin") === deployment.origin, "CORS mismatch");
    if (response.status !== expected) {
      const hint = response.status === 502 || response.status === 504
        ? " Check provider connectivity and backend routing credentials." : "";
      throw new Error("HTTP " + response.status + hint);
    }
    check(json && response.headers.has("x-request-id"), "Expected a JSON API response with a request ID");
    if (path.startsWith("trips/")) {
      check(response.headers.get("cache-control") === "no-store", "Missing no-store header");
    }
    return json;
  }

  async function city(name, state) {
    const result = await request("locations?q=" + name);
    check(result.success && Array.isArray(result.data), "Invalid location response");
    const match = result.data.find(p => p.name === name && p.state === state && p.country === "India");
    check(match && Number.isFinite(match.latitude) && Number.isFinite(match.longitude), "No verified city match");
    return match;
  }

  if (deployment?.origin) {
    await step("CORS preflight", async () => {
      const start = performance.now();
      const response = await fetch(new URL("/api/trips/analyze", baseUrl), {
        method: "OPTIONS", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { Origin: deployment.origin, "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type" },
      }).catch(() => null);
      check(response, "Preflight unreachable");
      details = " | HTTP " + response.status + " | " + Math.round(performance.now() - start) + " ms";
      check(response.ok && response.headers.get("access-control-allow-origin") === deployment.origin &&
        /POST/i.test(response.headers.get("access-control-allow-methods")) &&
        /content-type/i.test(response.headers.get("access-control-allow-headers")), "Invalid CORS response");
    });
  } else if (deployment) log("SKIPPED | CORS | No frontend origin supplied");
  const healthy = await step("Health", async () => {
    const health = await request("health");
    check(health.status === "ok" && health.application === "WinterShield AI", "Unexpected application");
    return true;
  });
  const origin = await step("Panipat", healthy && (() => city("Panipat", "Haryana")));
  const destination = await step("Chandigarh", healthy && (() => city("Chandigarh", "Chandigarh")));
  const departureTime = new Date((Math.floor(now / 3600000) + 3) * 3600000).toISOString();
  const analysis = await step("Journey report", origin && destination && (async () => {
    const result = await request("trips/analyze", { origin, destination, departureTime, flexibilityHours: 2, travelMode: "car" });
    const report = result.data;
    check(result.success && z.uuidv4().safeParse(report?.tripId).success, "Missing trip UUID");
    check(report.route?.geometry?.type === "LineString" && report.route.distanceMeters > 0 &&
      report.route.durationSeconds > 0 && report.checkpoints?.length >= 2 && report.checkpoints.length <= 12,
      "Invalid road geometry or checkpoints");
    check(report.requestedDeparture === departureTime && report.departureAlternatives?.length === 5 &&
      report.selectedWindow?.checkpointForecasts?.length === report.checkpoints.length &&
      report.dataSources?.weather && report.dataStatus && Array.isArray(report.limitations) &&
      result.meta?.isSnapshot === false && Date.parse(result.meta.expiresAt) > Date.parse(report.generatedAt),
      "Invalid journey report or expiry");
    const complete = report.departureAlternatives.filter(window => window.completenessStatus === "complete");
    check(report.rankedAlternatives?.length === complete.length &&
      report.rankedAlternatives.every(window => window.eligibleForRanking && window.coveragePercent === 100) &&
      isDeepStrictEqual(report.preferredWindow, report.rankedAlternatives[0] ?? null), "Invalid ranking");
    partial = complete.length !== 5 || report.dataStatus.visibility !== "complete" ||
      report.dataStatus.airQuality !== "available" || Boolean(report.dataStatus.weatherCode || report.dataStatus.airQualityCode);
    log("Route " + (report.route.distanceMeters / 1000).toFixed(1) + " km | " +
      report.checkpoints.length + " checkpoints | " + complete.length + "/5 complete windows");
    if (partial) log("INCOMPLETE | Check forecast availability and regional US AQI coverage.");
    return result;
  }));
  const persisted = await step("Saved report matches original", analysis && (async () => {
    const saved = await request("trips/" + analysis.data.tripId);
    check(saved.success && saved.meta?.isSnapshot && saved.meta.refreshed === false &&
      saved.meta.expiresAt === analysis.meta.expiresAt && isDeepStrictEqual(saved.data, analysis.data),
      "Snapshot contents or timestamps changed");
    return true;
  }));
  await step("Invalid input rejected", healthy && (async () => {
    const invalid = await request("trips/analyze", { departureTime: "invalid" }, 400);
    check(invalid.success === false && invalid.error?.code === "INVALID_JOURNEY_INPUT", "Unexpected error format");
  }));
  if (deployment) {
    for (const action of ["insight", "chat"]) {
      await step(action, persisted && (async () => {
        const body = action === "chat" ? { message: "Which checkpoint has the lowest visibility?" } : {};
        const { data } = await request("trips/" + analysis.data.tripId + "/" + action, body);
        const source = data?.provider;
        check(["bedrock", "gemini", "deterministic-fallback"].includes(source), "Invalid provider");
        details += " | " + source;
        check(source !== "deterministic-fallback", "AI unavailable");
        check(data.tripId === analysis.data.tripId && data.evidence?.length &&
          (action === "chat" ? data.answer : data.summary), "Missing response or evidence");
      }));
    }
  }
  log("PASS " + passed + " | FAIL " + failures + " | SKIPPED " + skipped + (partial ? " | INCOMPLETE" : ""));
  return failures === 0 && !partial && skipped === 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });
  const baseUrl = process.env.BACKEND_BASE_URL || "http://127.0.0.1:" + (process.env.PORT || 5000);
  if (!await validateBackend(baseUrl)) process.exitCode = 1;
}
