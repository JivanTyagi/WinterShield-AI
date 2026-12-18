// Synthetic geometry and hourly forecasts for repeatable demonstrations and tests.
export const now = Date.parse("2026-12-20T00:00:00Z") / 1000;
export const input = {
  origin: { name: "Demo start", latitude: 29, longitude: 76 },
  destination: { name: "Demo end", latitude: 29.25, longitude: 76.25 },
  requestedDeparture: now + 3 * 3600,
  flexibilityHours: 2,
  travelMode: "car",
};

export const route = {
  geometry: { type: "LineString", coordinates: [[76, 29], [76, 29.25], [76.25, 29.25]] },
  distanceMeters: 50000,
  durationSeconds: 5400,
  steps: [
    { way_points: [0, 1], duration: 3600 },
    { way_points: [1, 2], duration: 1800 },
  ],
};

function batch(points, fields) {
  return points.map(({ latitude, longitude }, index) => ({
    location: { latitude, longitude },
    gridPoint: { latitude, longitude },
    hourly: Array.from({ length: 72 }, (_, hour) => ({
      timeUtc: new Date((now + hour * 3600) * 1000).toISOString(),
      ...fields(hour, index),
    })),
  }));
}

const visibility = [100, 200, 400, 800, 1500, 1800, 1200, 500];
export const options = {
  tripId: "demo-001",
  fixture: true,
  clock: () => now,
  routing: async () => route,
  weather: async points => batch(points, (hour, index) => ({
    visibilityMeters: visibility[hour % 8] + 50 * index,
    temperatureC: 8, relativeHumidityPercent: 80, weatherCode: 3,
    precipitationMm: 0, windSpeedKmh: 5,
  })),
  airQuality: async points => batch(points, () => ({
    pm25MicrogramsPerM3: 20, pm10MicrogramsPerM3: 36, usAqi: 70,
  })),
};
