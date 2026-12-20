# WinterShield AI architecture

The React planner uses the Express API for location search, journey analysis and saved reports. Opening the frontend does not request weather or spend routing quota.

## Local setup

Use Node.js 22.16 and npm 10, the versions used for development. From the repository root, run `npm ci` on a fresh clone. Both workspaces use the root lockfile.

For live routing, copy `backend/.env.example` to `backend/.env` only if the local file does not already exist. Set `ORS_API_KEY` there. Memory storage needs no AWS settings. Configure Gemini only for live model use. No keys are needed to start the servers or run tests.

| Root command | What it does | Provider quota |
| --- | --- | --- |
| `npm run dev` | Starts Vite and Express with concurrently. Stop both with Ctrl+C. | None |
| `npm run test` | Runs Vitest with mocked providers and local Express requests. | None |
| `npm run build` | Builds the React frontend into `frontend/dist/`. | None |
| `npm run validate:apis` | Runs the [live validation workflow](API_VALIDATION.md) without starting either server. | Uses live requests |

## Browser connection check

1. Open http://localhost:5173. React requests `/api/health` on load.
2. Vite forwards `/api` requests to http://127.0.0.1:5000. Keep the backend port and proxy target in sync.
3. Express validates the empty query with Zod. A successful response contains `status` set to `ok`, the application name and a UTC timestamp. Unexpected query parameters return HTTP 400. Unknown routes return HTTP 404.
4. The Online indicator confirms that the backend responded. It says nothing about provider availability or travel conditions.

The Vite proxy runs during development. The static build does not include Express or a production proxy.

## Backend responsibilities

| Path | Responsibility |
| --- | --- |
| `backend/src/server.js` | Loads local settings and starts the HTTP listener. |
| `backend/src/app.js` | Configures Express independently of startup so tests can use an ephemeral port. |
| `routes/`, `controllers/`, `middleware/`, `schemas/` under `backend/src/` | Map requests to handlers, validate inputs and return consistent errors. |
| `backend/src/services/` | Normalize city matches, driving geometry and hourly forecasts. The shared forecast helper checks units and UTC alignment. |
| `backend/src/utils/http.js` | Uses native Node.js fetch, timeouts, bounded retries and Zod response checks. |
| `backend/scripts/validate-apis.js` | Calls providers through service modules independently of Express. |
| `backend/scripts/validate-backend.js` | Checks the running [REST API](BACKEND_API.md) with a live journey and snapshot retrieval. |

## Phase 2 journey engine

The [Journey Intelligence Engine](JOURNEY_ENGINE.md) is a backend module. It samples road geometry, estimates checkpoint arrival times and compares visibility across departure windows using two shared forecast batches.

| Root command | Purpose | Provider quota |
| --- | --- | --- |
| `npm run demo:engine` | Reproducible synthetic journey | None |
| `npm run validate:engine` | Full Panipat to Chandigarh engine check | Live calls |

## Phase 4 frontend

The [frontend guide](FRONTEND.md) describes how a single journey response drives the React Leaflet map, Recharts profiles and checkpoint table. React holds the selected departure and checkpoint locally. The browser fetches OpenStreetMap tiles directly.

## Phase 5 optional assistant

[Agentic AI](AGENTIC_AI.md) uses LangGraph.js to bound read-only tools over one saved report. Production selects Google Gemini (`gemini-3.5-flash-lite`). The optional Bedrock Converse adapter is unavailable due to AWS token throttling. Both AI endpoints can return a labelled deterministic report summary.

## Serverless deployment

AWS Amplify Hosting serves the manually uploaded static Vite build at [the production origin](https://wintershield-frontend.amplify.app). The browser calls the public API Gateway origin embedded at build time. SAM manages the separate `wintershield-ai` backend in `eu-north-1` and supplies the same single `AllowedOrigin` to API Gateway and Express. See the [current redeployment guide](REDEPLOY.md). HTTP API v2 maps the six REST routes to a Node 22 Lambda handler backed by CodeGenie serverless-express. The same createApp factory serves local HTTP. Lambda loads SecureStrings through its IAM role and reuses the configured Express adapter. Storage defaults to memory locally. DynamoDB mode uses a trip table and a shared cache table with isolated daily quota keys. The [AWS deployment guide](AWS_DEPLOYMENT.md) explains the SAM template, CloudWatch logs, runtime controls and cleanup.

## Development credits

The frontend uses React, React DOM, Vite, the React Vite plugin, Tailwind CSS and its Vite plugin. The backend uses Node.js ES modules, Express, dotenv and Zod. npm workspaces, concurrently and Vitest support development. OpenAI Codex and ChatGPT assisted with implementation, testing and documentation. See [API sources and credits](API_VALIDATION.md#sources-and-attribution) for data providers.

## Phase 3 local storage

The location endpoint and journey engine use cached providers. Trip endpoints use a separate snapshot repository. No AWS account is needed for local storage.

### Trip analysis and retrieval

Send JSON to `POST /api/trips/analyze` with `origin` and `destination` from location search, a timezone-qualified ISO `departureTime`, and optional `flexibilityHours` and `travelMode`. Use city labels only. Extra location fields such as addresses are discarded. Country must be India. The API checks coordinate ranges and the supplied country, but does not independently verify that a coordinate is inside the national border.

The engine generates a random UUID and returns the [journey report](JOURNEY_ENGINE.md#json-report-contract) in `data`. Both complete and partial reports return HTTP 200. Inspect `data.dataStatus` and each window's coverage before presenting results. The expiry time is in `meta.expiresAt`.

Use `GET /api/trips/:tripId` for the stored report. It returns the same `data` and expiry with `meta.isSnapshot` true and `meta.refreshed` false. Forecast freshness is relative to the original retrieval times. The server does not refresh data or extend expiry on read. Malformed IDs return 400. Unknown and expired IDs return 404.

Both endpoints set `Cache-Control: no-store`. There is no list endpoint or user authentication. Anyone possessing a trip ID can retrieve its route and forecast snapshot until expiration or eviction. Keep IDs and retrieval URLs private.

### Asynchronous contracts

- `createMemoryCache({ maxEntries, clock })` exposes `get(key)`, `set(key, value, ttlSeconds)` and `delete(key)`. Reads return a copy or null. A zero TTL removes an entry.
- `createMemoryTrips({ maxEntries, ttlSeconds, clock })` exposes `save(report)`, `findById(tripId)` and `delete(tripId)`. Save returns `{ expiresAt }`. A lookup returns `{ report, expiresAt }` or null. Keep the original report generation time. Only pass the validated analysis report, never request headers or raw bodies.
- Both use integer UTC seconds for the injected clock and ISO UTC timestamps in responses. Store JSON-compatible data. Copies isolate mutations. Expiration is checked on read. Storage pressure removes expired items first, then the least recently used item. Reading never renews expiry.
- These Maps are per-process, disappear on restart and are intended for local MVP use. Capacity pressure can remove snapshots early. The DynamoDB repositories check expiry before returning records even when physical cleanup is delayed.

### Settings

Defaults work without editing the local environment. Set values in `backend/.env` and restart to override them.

| Setting | Default | Meaning |
| --- | ---: | --- |
| TRIP_TTL_SECONDS | 3600 | Maximum snapshot lifetime |
| TRIP_MAX_ENTRIES | 200 | Snapshot capacity |
| CACHE_MAX_ENTRIES | 500 | Shared provider entry capacity |
| GEOCODING_CACHE_TTL_SECONDS | 86400 | Search results |
| WEATHER_CACHE_TTL_SECONDS | 900 | Whole weather batch |
| AIR_QUALITY_CACHE_TTL_SECONDS | 900 | Whole regional forecast batch |
| ROUTE_CACHE_ENABLED | false | Route reuse requires explicit opt-in |
| ROUTE_CACHE_TTL_SECONDS | 86400 | Applies only when route reuse is enabled |

A zero provider TTL disables storage. Identical simultaneous calls share one pending operation. Cache keys use versioned hashes of provider-specific public parameters, including exact ordered coordinates and the UTC forecast day. The provider service validates the response before storage. Incomplete numeric series bypass storage. Failed requests are removed from the pending registry and never saved.

The locations API uses the `X-Cache` response header. Status values are `hit` for stored data, `miss` for a new stored result, `shared` for an in-flight operation and `bypass` for unstored data. Cached engine sources retain the original fetchedAt, retrievedAt and expiresAt timestamps. Cache outages fall back to direct calls.

### Provider review

For this noncommercial MVP, temporary reuse follows the [Open-Meteo licence](https://open-meteo.com/en/license), [free API terms](https://open-meteo.com/en/terms), [GeoNames credits](https://www.geonames.org/export/) and [CAMS attribution requirements](https://open-meteo.com/en/docs/air-quality-api). See [provider credits](API_VALIDATION.md#sources-and-attribution). Route caching defaults to disabled because reuse permission was unclear in the [HeiGIT terms](https://account.heigit.org/info/tos) and [provider discussion](https://ask.openrouteservice.org/t/persistent-storage-and-commercial-reuse-of-directions-api-route-geometry/8057). Confirm permission before enabling it.
