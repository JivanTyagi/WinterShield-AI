# WinterShield AI backend API

Run `npm run dev` from the root. Use `http://127.0.0.1:5000` as the base URL or use the Vite proxy at `http://localhost:5173`. Send JSON with Content-Type application/json. Every Express response includes a server-generated X-Request-Id. No AWS credentials or client-side provider keys are required.

## Production origin

The public API base is `https://7mh6eee05j.execute-api.eu-north-1.amazonaws.com`. Append the paths below once. The `wintershield-ai` SAM stack in `eu-north-1` sets `AllowedOrigin=https://wintershield-frontend.amplify.app` for API Gateway and passes it to Express as `FRONTEND_ORIGINS`. The local multi-origin example below applies to development only. See [deployment checks](API_VALIDATION.md#amplify-migration).

## Request flow

```mermaid
flowchart TD
    A[Client] --> B[Request ID and completion log]
    B --> C[Security headers and origin check]
    C --> D[Endpoint rate limit and JSON size limit]
    D --> E[Validate query, body or path]
    E --> H[Health]
    E --> L[Location search]
    E --> T[Trip service]
    L --> P[Provider cache]
    T --> J[Journey engine]
    J --> P
    P -->|Miss or bypass| U[Validated upstream calls]
    J --> S[Save report in trip repository]
    E -->|Retrieve UUID| R[Read unexpired snapshot]
    R --> S2[Original report without provider calls]
    E -->|Invalid| X[Structured error]
```

## Endpoints

### GET /api/health

```sh
curl -i http://127.0.0.1:5000/api/health
```

Takes no query parameters. HTTP 200 contains `status` equal to `ok`, `application` equal to `WinterShield AI` and a UTC ISO `timestamp`. This endpoint checks backend availability only. It keeps its original response shape for the React connection indicator.

### GET /api/locations?q=Panipat

```sh
curl -i 'http://127.0.0.1:5000/api/locations?q=Panipat'
```

Supply only one q value of 2–100 characters after trimming. HTTP 200 returns `{ "success": true, "data": [] }` for no matches. Otherwise data has up to five Indian city matches. Each contains a numeric id, name, nullable state, country, latitude, longitude and nullable timezone. Match the intended state before analysis. X-Cache describes the lookup.

### POST /api/trips/analyze

Use public city labels only. Each city requires a name, country equal to India, latitude from −90 to 90 and longitude from −180 to 180. The backend drops additional location fields. The country label and range checks do not verify national boundaries. Origin and destination coordinates must differ. Do not submit contact names, street addresses or credentials.

The following shell example uses the verified city coordinates from the [18 December 2026 provider run](API_VALIDATION.md#historical-live-run) and generates a departure three hours ahead. It makes live requests.

```sh
departure=$(node -p 'new Date(Date.now() + 3 * 3600000).toISOString()')
curl -sS http://127.0.0.1:5000/api/trips/analyze \
  -H 'Content-Type: application/json' \
  --data-binary @- <<EOF_REQUEST
{
  "origin": {"name":"Panipat","country":"India","latitude":29.38747,"longitude":76.96825},
  "destination": {"name":"Chandigarh","country":"India","latitude":30.73629,"longitude":76.7884},
  "departureTime": "$departure",
  "flexibilityHours": 2,
  "travelMode": "car"
}
EOF_REQUEST
```

Departure must be an ISO timestamp with Z or a numeric timezone offset within the next 48 hours. Flexibility accepts integers 0–2 and defaults to 2. Travel mode defaults to car, the only supported mode. The actual route is limited to 500 km and eight estimated hours.

HTTP 200 includes `success: true`, the complete [journey report](JOURNEY_ENGINE.md#json-report-contract) under data, and meta with an ISO expiresAt, isSnapshot false and refreshed false. The report includes a random UUID v4 tripId, generatedAt, route geometry, checkpoints, selectedWindow, chronological departureAlternatives, rankedAlternatives, preferredWindow, dataSources, dataStatus and limitations.

**Check completeness even on HTTP 200.** The selected window reports coveragePercent and completenessStatus. Each alternative is ranked only when every checkpoint has visibility. Missing weather can produce a null preferredWindow and an empty ranking. Missing regional air quality leaves visibility ranking intact. Inspect dataStatus.weatherCode and airQualityCode for FORECAST_UNAVAILABLE or INCOMPLETE_FORECAST. A cached source retains its original fetchedAt and retrievedAt times. Report generation time is separate.

### GET /api/trips/:tripId

Use the value of data.tripId returned by analysis. In a local terminal where TRIP_ID holds that UUID, run

```sh
curl -i "http://127.0.0.1:5000/api/trips/$TRIP_ID"
```

HTTP 200 returns the same data and expiry, with meta.isSnapshot true and meta.refreshed false. Retrieval never requests updated forecasts or renews the snapshot. Both trip endpoints set Cache-Control to no-store.

**Anyone with the ID can retrieve this analysis until expiry or eviction.** There is no authentication or list endpoint. Keep URLs, responses and collection variables private. IDs can also appear in browser history or upstream proxy logs. Restarting the local process clears snapshots.

## Errors

Errors contain a stable code, a message and the matching request ID. Example with a placeholder ID

```json
{
  "success": false,
  "error": {
    "code": "INVALID_TRIP_ID",
    "message": "Use the UUID returned by trip analysis.",
    "requestId": "<server-generated UUID>"
  }
}
```

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | INVALID_QUERY, INVALID_JSON, INVALID_JOURNEY_INPUT, INVALID_TRIP_ID | Correct the indicated input. |
| 400 | ROUTE_LIMIT_EXCEEDED | Choose a shorter journey. |
| 403 | ORIGIN_DENIED | The supplied Origin is outside the configured list. |
| 404 | ROUTE_NOT_FOUND, TRIP_NOT_FOUND | Unknown endpoint, missing snapshot, expiry or eviction. |
| 413 | BODY_TOO_LARGE | Reduce JSON size. |
| 4xx | INVALID_REQUEST | A request parsing or HTTP client error occurred. |
| 429 | RATE_LIMITED | Wait for Retry-After seconds. |
| 500 | INTERNAL_ERROR | Unexpected failure, including a failed snapshot save. |
| 502 | ROUTE_UNAVAILABLE, INVALID_ROUTE_GEOMETRY, PROVIDER_UNAVAILABLE | Check routing credentials or provider availability. |
| 504 | PROVIDER_TIMEOUT, REQUEST_TIMEOUT | Upstream or overall processing time exceeded. |

## Caching and storage

The [asynchronous repository contracts](ARCHITECTURE.md#asynchronous-contracts) isolate storage from the service layer. Cache operations are get, set with TTL, and delete. Trip operations are save, findById and delete. Local Maps store copies with absolute expiry. Reads discard expired entries. At capacity, expired entries are removed first and the least recently used remaining entry is evicted if necessary. The repositories are process-local and disappear on restart.

Cache keys hash explicit parameters with provider and schema version. They include normalized query, exact ordered coordinates, profile, forecast fields, horizon and UTC day where applicable. A miss fetches once for simultaneous identical calls. Failed responses are never stored. Valid but incomplete numeric forecast series bypass storage. A cache failure falls back to direct provider results. Cache status is hit, miss, shared or bypass. Reads never extend freshness. Cache expiry, explicit deletion, key changes or a process restart invalidate reuse.

Routing reuse defaults to disabled pending confirmation of [provider terms](ARCHITECTURE.md#provider-review). A temporary report still contains its route for the trip retrieval feature. See [data credits](API_VALIDATION.md#sources-and-attribution).

With STORAGE_PROVIDER=dynamodb, set TRIP_TABLE_NAME and CACHE_TABLE_NAME. DynamoDB keeps compressed snapshots and cache values with numeric TTL. The HTTP contract retains ISO timestamps. Reads reject expired records. See [deployment](AWS_DEPLOYMENT.md) for role configuration, quotas and table creation. Oversized snapshots return 413 SNAPSHOT_TOO_LARGE. DAILY_LIMIT returns 429 and QUOTA_UNAVAILABLE returns 503.

## Configuration

Use backend/.env locally. The example file contains placeholders only. Restart after changes. Defaults are listed below.

| Variable | Default | Use |
| --- | --- | --- |
| PORT | 5000 | Express listener. Keep the Vite target aligned. |
| NODE_ENV | development | Local runtime mode. |
| ORS_API_KEY | empty | Backend-only HeiGIT key for actual road routing. |
| ORS_BASE_URL | https://api.heigit.org/openrouteservice/v2 | Official allowed routing base. |
| FRONTEND_ORIGINS | http://localhost:5173,http://127.0.0.1:5173 | Comma-separated exact browser origins with no trailing slash. |
| RATE_WINDOW_SECONDS | 60 | Fixed window per endpoint in seconds. |
| LOCATION_RATE_LIMIT | 30 | Location requests per socket IP per window. |
| ANALYSIS_RATE_LIMIT | 5 | Analysis attempts per socket IP per window, including invalid input. |
| JSON_LIMIT_BYTES | 16384 | Maximum parsed JSON request size. |
| REQUEST_TIMEOUT_MS | 25000 | Controller work deadline, positive and at most 29000. |
| BACKEND_BASE_URL | http://127.0.0.1:5000 | Smoke command origin. When unset, uses the configured PORT on 127.0.0.1. |
| TRIP_TTL_SECONDS | 3600 | Snapshot lifetime. |
| TRIP_MAX_ENTRIES | 200 | Snapshot capacity. |
| CACHE_MAX_ENTRIES | 500 | Combined provider cache capacity. |
| GEOCODING_CACHE_TTL_SECONDS | 86400 | Location results. |
| WEATHER_CACHE_TTL_SECONDS | 900 | Weather batch. |
| AIR_QUALITY_CACHE_TTL_SECONDS | 900 | Regional forecast batch. |
| ROUTE_CACHE_TTL_SECONDS | 86400 | Optional route cache lifetime. |
| ROUTE_CACHE_ENABLED | false | Enable only after checking usage permission. |
| AWS_REGION, BEDROCK_MODEL_ID | eu-north-1, amazon.nova-lite-v1:0 | Used only with Bedrock. |
| GEMINI_API_KEY, GEMINI_MODEL | empty | Both required to use Gemini. Production model is `gemini-3.5-flash-lite`. |
| AI_PROVIDER | gemini in example | Select gemini or bedrock. Unset defaults to bedrock. |
| AI_FALLBACK_ENABLED | false | Permit Gemini after eligible Bedrock failures only. |

## Request safeguards and logs

The API sets nosniff, framing restrictions, a restrictive content security policy and no-referrer. Browser origins are matched exactly. Requests without Origin, including command-line clients, can still reach the API. CORS does not provide authentication. Preflight supports GET, POST and Content-Type.

Short-window limits are per process and socket address. In Lambda the adapter sets that address from the API Gateway source IP. Daily limits are shared through DynamoDB with independent DAILY_ANALYSIS_LIMIT and DAILY_AI_LIMIT settings. Forwarded IP headers are ignored. Users behind the same proxy can share counters. Configure trusted proxies explicitly and move throttling to shared infrastructure before multi-instance deployment. See [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies.html) and [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).

The local listener configures 10-second header and 15-second incoming-request timeouts. The controller deadline starts after parsing and validation. A timed-out caller receives 504. Shared outbound requests may finish for other callers. Each provider attempt has an eight-second timeout and at most one eligible GET retry. POST routing is never retried automatically.

JSON logs on standard output include UTC timestamp, level, request ID, method, route pattern, HTTP status and elapsed milliseconds. Depending on the handler they include error code, provider, cache status or aggregate checkpoint and window counts. Raw URLs, coordinates, request bodies, trip IDs and credentials are omitted. No CloudWatch service is connected.

## Postman and smoke validation

1. Start both servers with `npm run dev`. Configure the routing key in the backend only.
2. Import [WinterShield_AI.postman_collection.json](WinterShield_AI.postman_collection.json) in Postman. Set baseUrl to the backend origin without /api.
3. Run the first seven requests in order. Searches capture origin and destination. Analysis sets departureTime dynamically and saves tripId. The same collection run compares the retrieved report with the original in a temporary variable. The final two requests expect 400 and 404.
4. Keep the collection private after a live run. Clear tripId, departureTime and any saved responses before exporting or sharing. The unknown-trip check uses a [generated UUID](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/write-scripts/variables-list). See [Postman variable scopes](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-variables/).

Alternatively, run `npm run validate:backend` from a second terminal. The command checks health, both cities, a future trip, snapshot equality and invalid input. Failed prerequisites skip dependent checks. A failure, skip or incomplete live report gives a nonzero exit code. Use `npm test` for regular development to conserve API quota.

On 18 December 2026 the live backend check passed six steps. Panipat to Chandigarh returned 161.0 km, eight checkpoints and five complete forecast visibility windows. The retrieved report matched the saved analysis. This is a historical forecast validation. Newman separately ran seven collection requests and 22 assertions against fixtures.

## Optional AI requests

These endpoints require the private UUID returned by analysis. Both use JSON, no-store responses and the existing error envelope. The optional Postman folder makes potentially billable calls. Run it only with a current saved trip.

| Endpoint | Example JSON body |
| --- | --- |
| POST /api/trips/:tripId/insight | `{}` |
| POST /api/trips/:tripId/chat | `{"message":"Which checkpoint has the lowest visibility?","history":[]}` |

Either body accepts `activeDepartureTimestamp` copied exactly from an existing alternative in UTC. Omit it to use the requested window. History entries contain only `role` (user or assistant) and `content` (up to 1,500 characters). Default limits are eight entries and 1,000 characters for a new message. Unknown fields, other roles and unanalysed active departures return 400. Invalid UUIDs return 400. Missing or expired snapshots return 404.

On HTTP 200, `success` is true. `data` includes tripId, activeDepartureTimestamp, generatedAt, provider, model, evidence, limitations and toolsUsed. Briefings include summary. Chat includes answer and suggestedQuestions. Inspect provider to distinguish bedrock, gemini and deterministic-fallback. A deterministic response has a null model. Both routes share four requests per address per rate window by default. HTTP 429 includes Retry-After. See [AI setup and limitations](AGENTIC_AI.md).

## Phase 7 additions

Insight data includes sections with route, selected, best, differenceMeters, lowest and coverage. Missing differences are null. Accepted model prose is also available in explanation. Existing summary and chat answer fields remain. Direct data lookups and scope redirects use deterministic-fallback with a null model. A redirect can have an empty evidence list. HTTP 409 WINDOW_ELAPSED asks the client to retry if the comparison changed during generation.
