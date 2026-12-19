# Journey Intelligence Engine

The engine compares forecast visibility along a car journey. The engine returns a report and leaves the requested departure unchanged. It does not predict accidents or guarantee road safety.

## Try it locally

After [local setup](ARCHITECTURE.md#local-setup), run these commands from the repository root.

| Command | Use |
| --- | --- |
| `npm run demo:engine` | Prints synthetic fixture data with a fixed clock. Requires no credentials. |
| `npm run test -- tests/engine` | Runs deterministic engine tests. |
| `npm run test` and `npm run build` | Run all tests and build the production frontend. |
| `npm run validate:engine` | Uses real forecasts and a road route. Reserve this for changes that need live verification. |

The live check resolves Panipat in Haryana and Chandigarh in Chandigarh, then sets departure to the next whole UTC hour plus two hours. Normally it makes two geocoding calls, one route request and two forecast batches. Transient GET retries may add requests. No key means SKIPPED before any provider call. FAIL or INCOMPLETE sets exit code 1. See [credentials, usage limits and attribution](API_VALIDATION.md). Neither command needs a running server.

## Data flow

```mermaid
flowchart TD
  A[Validate journey and clock] --> B[Request driving route]
  B --> C[Check limits and sample LineString]
  C --> D[Estimate time offsets once]
  D --> E[Hourly weather batch]
  D --> F[Regional air quality batch]
  E --> G[Associate by checkpoint ID]
  F --> G
  G --> H[Align arrival times for each departure]
  H --> I[Visibility metrics and coverage]
  I --> J[Rank complete windows]
  J --> K[Selected window and comparison report]
```

## Input

Call `analyzeJourney(input, options)` in `backend/src/engine/journeyOrchestrator.js`. This example uses the shipped fixture and makes no external requests.

```js
import { analyzeJourney } from "./backend/src/engine/journeyOrchestrator.js";
import { input, options } from "./backend/scripts/fixtures/journey.js";

const report = await analyzeJourney(input, options);
console.log(report.selectedWindow.minimumVisibilityMeters);
```

Each endpoint needs a name, latitude and longitude. The two coordinate pairs must differ. Use verified locations from the India geocoder. Coordinate bounds alone do not enforce national borders. Travel mode defaults to car. Pass `requestedDeparture` as UTC epoch seconds or an ISO timestamp with Z or a numeric offset. It must fall between the supplied current time and 48 hours later, inclusive. Flexibility defaults to two whole hours and accepts 0, 1 or 2.

The optional `clock` function returns UTC epoch seconds. Options can also supply `routing`, `weather`, `airQuality`, `tripId` and `limits`. The default limits are 500000 meters and 28800 seconds. Override them with `limits.maxDistanceMeters` and `limits.maxDurationSeconds`. These are product scope limits.

## Road sampling and ETA

1. Keep the original GeoJSON LineString in longitude, latitude order. Convert degrees to radians by multiplying by π/180. For each pair of neighboring vertices, compute the Haversine term `a = sin²(Δlat/2) + cos(lat1) cos(lat2) sin²(Δlon/2)`. The arc length is `2 × 6371000 × asin(√a)` meters. Add each arc to the running distance. Repeated vertices add zero.
2. Divide the provider road length by 25 km, round up and cap at 11 intervals. This produces 2–12 checkpoints including both ends. Scan the cumulative distances in order. At each target fraction, interpolate only inside the enclosing segment. Skip zero-length segments. Keep both the geometric distance and the same fraction of provider road length.
3. Use mapped step or segment durations if vertex ranges join continuously, cover the line and sum to within the larger of one second or 2% of total duration. Interpolate elapsed time inside each step by geometric progress and rescale for rounding. Otherwise multiply road progress by route duration. The first offset is zero and the last is the full duration.
4. Add offsets to each candidate departure in UTC seconds. Convert report timestamps to ISO 8601 UTC at millisecond precision. Crossing midnight needs no special case. The duration estimate is fixed across departures and excludes stops and live traffic adjustments.

## Forecast alignment

[Open-Meteo weather](https://open-meteo.com/en/docs) and [air quality](https://open-meteo.com/en/docs/air-quality-api) accept comma-separated coordinate pairs and return a list for batches. The [provider release notes](https://github.com/open-meteo/open-meteo/releases) describe JSON location IDs with zero omitted. When IDs appear, reorder by ID and reject missing or duplicate positions. For ID-free lists, preserve request order. This fallback cannot detect provider reordering. Keep grid coordinates separate from the original requests, since two points may share one grid cell.

The forecast adapter checks units, zero UTC offset, 72 hourly timestamps from midnight, batch size, consistent start times and array lengths. Malformed batches fail validation. The adapter keys each series by checkpoint ID and records provider and retrieval time. No model issue time is assumed.

Binary search finds the first hour at or after arrival. Use exact visibility on an exact match. Otherwise take the lower of the two immediately surrounding values only if both exist and the interval is one hour. Zero meters is valid. A null value means unknown. An out-of-range arrival or a gap gives unavailable. Never substitute humidity for visibility. Additional context and regional air quality use the nearest hour, preferring the earlier hour on ties. Missing values stay null.

## Comparing windows

Generate hourly departures on either side of the request, excluding past times. Keep at most five. Each comparison reuses both forecast batches.

- Coverage is 100 times the count of known visibility values divided by the checkpoint count. Record the lowest known visibility and the first checkpoint reaching it.
- For each adjacent pair with two values, multiply their mean by road distance between them. Divide the sum by the included distance. This trapezoidal approximation never bridges missing points. With no covered interval the mean is null. Partial means describe only covered intervals.
- Rank only windows with visibility at every checkpoint, including the destination. Prefer a higher minimum, then a higher distance-weighted mean, then less deviation from the request, then an earlier departure. If none qualify, the preferred window is null. Air quality is independent.

## JSON report contract

| Fields | Meaning |
| --- | --- |
| `tripId`, `analysisVersion`, `generatedAt` | Identifier, report version and UTC generation time. Supply a fixed ID and clock for repeatable fixtures. |
| `origin`, `destination`, `requestedDeparture`, `flexibilityHours` | Validated locations and original schedule. |
| `route` | Original geometry, distanceMeters, durationSeconds, provider and etaEstimationMethod. |
| `checkpoints` | Ordered cp-0 onward, coordinates, latitude, longitude, geometrySegmentIndex, geometryDistanceMeters, distanceFromOriginMeters, routeProgress and offsetSeconds. |
| `selectedWindow`, `departureAlternatives` | Requested window and all chronological windows including the request. |
| `rankedAlternatives`, `preferredWindow`, `comparisonExplanation` | Complete windows in rank order, the first or null, and an explanation. |
| `dataSources`, `dataStatus`, `limitations` | Provider metadata, selected visibility completeness, comparison-wide availability codes and caveats. |

Each window contains departureTimestamp, estimatedArrivalTimestamp, checkpointForecasts, minimumVisibilityMeters, worstVisibilityCheckpointId, distanceWeightedAverageVisibilityMeters, knownCheckpointCount, totalCheckpointCount, coveragePercent, completenessStatus, eligibleForRanking, rankingReasons and limitations.

Each checkpoint forecast contains its ID, estimatedArrival, visibilityMeters, dataStatus, alignmentMethod, surrounding timestamps, source, weatherContext, airQuality and explanationReasons. Context uses °C, relative humidity percent, WMO code, precipitation in mm and wind in km/h. Regional PM2.5 and PM10 use µg/m³. US AQI uses the US scale.

Invalid inputs, routing failures, malformed geometry and exceeded limits throw JourneyError with code INVALID_JOURNEY_INPUT, ROUTE_UNAVAILABLE, INVALID_ROUTE_GEOMETRY or ROUTE_LIMIT_EXCEEDED. Forecast failures are recoverable. FORECAST_UNAVAILABLE indicates a failed retrieval. INCOMPLETE_FORECAST flags unusable or incomplete comparison data. Weather failure leaves the ranking empty. Regional air quality failure leaves visibility ranking intact.

## Cost, tests and limits

For V vertices, S routing steps, C checkpoints, H hours and W windows, sampling and timing take O(V + S + C). Forecast normalization takes O(CH) plus up to O(C log C) for location IDs. Comparing windows takes O(WC log H + W log W). Working storage including results is O(V + S + CH + WC).

Vitest exercises geometry, step coverage, midnight, missing intervals, ranking ties, scope limits and provider outages. Spies verify one forecast request per provider across all windows. The fixture checks integration without live quota. One live run checks provider compatibility.

Spacing, step tolerance, lower-of-two alignment and ranking are prototype heuristics. They have no empirical road-safety calibration. Grid forecasts can miss localized fog and rapidly changing conditions. Three calendar days can end before a late arrival. Coverage measures sampled availability only.

## Historical validation on 18 December 2026

The live Panipat–Chandigarh run returned 161.0 km, approximately 122 minutes and eight checkpoints using provider step timing. All five windows had full visibility coverage. At 13:00 UTC the minimum was 6100 m. At 11:00 and 12:00 UTC the minimum was 6320 m and the weighted mean was 6777.1 m. The closer 12:00 window ranked first. These were model forecasts for that run.

Weather by [Open-Meteo](https://open-meteo.com/), with regional air quality from CAMS and location data from GeoNames. © openrouteservice.org by HeiGIT | Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The engine samples routes and summarizes forecast data. See [source credits](API_VALIDATION.md#sources-and-attribution).
