import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { searchLocations } from "../backend/src/services/geocoding.service.js";
import { getDrivingRoute } from "../backend/src/services/routing.service.js";
import { getWeatherForecast } from "../backend/src/services/weather.service.js";
import { getAirQualityForecast } from "../backend/src/services/airQuality.service.js";

// Never read local credentials or contact providers in script tests.
vi.mock("dotenv", () => ({ default: { config: vi.fn() } }));
vi.mock("../backend/src/services/geocoding.service.js");
vi.mock("../backend/src/services/routing.service.js");
vi.mock("../backend/src/services/weather.service.js");
vi.mock("../backend/src/services/airQuality.service.js");

const start = { name: "Panipat", state: "Haryana", country: "India", latitude: 29, longitude: 77 };
const end = { name: "Chandigarh", state: "Chandigarh", country: "India", latitude: 30, longitude: 76 };
const originalExitCode = process.exitCode;
let log;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("ORS_API_KEY", "test-only");
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  searchLocations.mockResolvedValueOnce([start]).mockResolvedValueOnce([
    { ...end, state: "Tripura" }, end,
  ]);
  getDrivingRoute.mockResolvedValue({
    geometry: { coordinates: [[77, 29], [76.8, 29.4], [76, 30]] },
    distanceMeters: 150000,
    durationSeconds: 8000,
  });
  getWeatherForecast.mockImplementation(points =>
    points.map(() => ({ hourly: [{ visibilityMeters: 0 }] }))
  );
  getAirQualityForecast.mockImplementation(points =>
    points.map(() => ({ hourly: [{ usAqi: 50 }] }))
  );
});

afterEach(() => {
  process.exitCode = originalExitCode;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

test("requests one route and one batch per forecast provider", async () => {
  await import("../backend/scripts/validate-apis.js");
  const checkpoint = { name: "Route point", latitude: 29.4, longitude: 76.8 };
  expect(searchLocations).toHaveBeenCalledTimes(2);
  expect(getDrivingRoute).toHaveBeenCalledExactlyOnceWith(start, end);
  expect(getWeatherForecast).toHaveBeenCalledExactlyOnceWith([start, checkpoint, end]);
  expect(getAirQualityForecast).toHaveBeenCalledExactlyOnceWith([start, checkpoint, end]);
  expect(log).toHaveBeenCalledWith(expect.stringMatching(/^PASS +Weather/));
});

test("a missing routing key skips only routing", async () => {
  vi.stubEnv("ORS_API_KEY", "");
  await import("../backend/scripts/validate-apis.js");
  expect(getDrivingRoute).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith(expect.stringMatching(/^SKIPPED +Routing/));
  expect(getWeatherForecast).toHaveBeenCalledExactlyOnceWith([start, end]);
  expect(getAirQualityForecast).toHaveBeenCalledExactlyOnceWith([start, end]);
});

test("missing visibility fails weather but still checks regional air quality", async () => {
  getWeatherForecast.mockImplementation(points =>
    points.map(() => ({ hourly: [{ visibilityMeters: null }] }))
  );
  await import("../backend/scripts/validate-apis.js");
  expect(log).toHaveBeenCalledWith(expect.stringMatching(/^FAIL +Weather/));
  expect(log).toHaveBeenCalledWith(expect.stringMatching(/^PASS +Regional/));
  expect(process.exitCode).toBe(1);
});
