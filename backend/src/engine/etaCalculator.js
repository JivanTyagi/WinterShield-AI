// Only use provider durations when their vertex ranges cover the entire line.
function timedSpans(steps, distances, duration) {
  if (!Array.isArray(steps)) return null;
  const spans = [];
  let vertex = 0;
  let elapsed = 0;
  for (const step of steps) {
    if (!Array.isArray(step?.way_points) || step.way_points.length !== 2) return null;
    const [start, end] = step.way_points;
    if (start !== vertex || !Number.isInteger(end) || end < start || end >= distances.length ||
        !Number.isFinite(step.duration) || step.duration < 0) return null;
    vertex = end;
    if (distances[start] === distances[end]) {
      if (step.duration > 0) return null;
      continue;
    }
    spans.push({ from: distances[start], to: distances[end], elapsed, seconds: step.duration });
    elapsed += step.duration;
  }
  // Allow small differences from rounding individual provider steps.
  if (vertex !== distances.length - 1 || !elapsed ||
      Math.abs(elapsed - duration) > Math.max(1, duration * 0.02)) return null;
  return { spans, scale: duration / elapsed };
}

export function calculateOffsets(route, { checkpoints, distances }) {
  const duration = route.durationSeconds;
  const timing = timedSpans(route.steps, distances, duration);
  let index = 0;
  const timed = checkpoints.map(point => {
    let offsetSeconds = point.routeProgress * duration;
    if (timing && point.routeProgress > 0 && point.routeProgress < 1) {
      const distance = point.geometryDistanceMeters;
      while (timing.spans[index].to < distance) index++;
      const span = timing.spans[index];
      const fraction = (distance - span.from) / (span.to - span.from);
      offsetSeconds = (span.elapsed + fraction * span.seconds) * timing.scale;
    }
    return { ...point, offsetSeconds };
  });
  return {
    checkpoints: timed,
    etaEstimationMethod: timing ? "provider-duration-based" : "distance-proportional",
  };
}

export function iso(seconds) {
  return seconds == null ? null : new Date(Math.round(seconds * 1000)).toISOString();
}
