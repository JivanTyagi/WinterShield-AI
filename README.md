# WinterShield AI

**Compare forecast visibility along a road journey in India, checkpoint by checkpoint, at the time you expect to arrive.**

Built for WeMakeDevs × AWS Winter Hacks 2026. A driver leaving Panipat at dawn may reach the middle of the route hours after checking the weather at home. WinterShield AI uses the shape and duration of a driving route to compare that journey across several departure times.

[Hackathon submission](docs/HACKATHON_SUBMISSION.md) · [Three-minute demo](docs/DEMO_SCRIPT.md) · [Deployment guide](docs/REDEPLOY.md) · [Security review](docs/PHASE7_AUDIT.md)

## What you can do

- Search for two Indian locations and select a departure within 48 hours in Indian Standard Time.
- Inspect the road line, representative checkpoints, estimated arrivals and visibility profile. See regional US AQI separately.
- Switch among up to five analysed departures. The map, charts and checkpoint table use the same selected window without another route or weather request.
- Request a briefing or ask a follow-up. Supporting evidence comes from the saved trip. A labelled report summary remains available if inference fails.
- Reopen the last available snapshot in the same browser session. The default snapshot lifetime is one hour.

## Screenshots

![Journey planner with origin, destination and IST departure controls](docs/screenshots/planner.png)

![Desktop route report with checkpoint map, comparisons and charts](docs/screenshots/report.png)

[Mobile report](docs/screenshots/mobile.png) · [Phase 7 mobile briefing with synthetic data](docs/screenshots/briefing-fixture.png)

The planner and report captures are from local browser verification on 18 December 2026. The new briefing capture is an explicitly labelled offline fixture with AI disabled. None of these images represents current conditions.

## Deployment status

The existing deployment uses **Netlify** for the React/Vite site and **AWS in eu-north-1** for the backend. Gemini is the active AI provider. The Bedrock Converse adapter is retained, but the account has reported an access restriction. Amplify is an unused alternative. Phase 7 changes await review and manual redeployment. See the [audit](docs/PHASE7_AUDIT.md) for the limits of local verification.

```mermaid
flowchart TD
  Browser[Browser] --> Web[Netlify · React and Vite]
  Browser --> Tiles[OpenStreetMap tiles]
  Browser --> API[API Gateway HTTP API]
  API --> App[Lambda · Node 22 and Express]
  App --> Engine[Journey engine]
  Engine --> ORS[openrouteservice road geometry]
  Engine --> Weather[Open-Meteo weather and CAMS forecasts]
  App --> Geo[Open-Meteo geocoding]
  App --> DB[DynamoDB · snapshots, cache and daily counters]
  App --> SSM[Systems Manager Parameter Store]
  App --> Agent[LangGraph.js assistant]
  Agent --> Tools[Read-only saved journey tools]
  Agent --> Gemini[Google Gemini]
  API --> Logs[CloudWatch Logs]
  App --> Logs
```

AWS SAM and CloudFormation define the public routes, execution role, function, log groups and two on-demand tables. The backend retrieves encrypted provider keys with its execution role. Local development uses memory storage.

## How departure comparison works

1. Resolve selected locations and request a driving route from openrouteservice. Sample its geometry, including both endpoints. Estimate each checkpoint's elapsed time using mapped route durations when available, otherwise proportional progress.
2. Generate hourly departures up to two hours either side of the request. Exclude elapsed candidates. Add the same checkpoint offsets to each departure in UTC. Display times in IST.
3. Reuse weather and air-quality forecast batches. At an exact hour use that visibility reading. Between consecutive hours use the lower of both available readings. A gap stays unknown and a genuine zero stays zero. Regional US AQI uses the nearest forecast hour.
4. Rank only windows with complete visibility. Prefer the highest minimum, then the highest distance-weighted mean, then the smallest change from the requested departure, then the earlier departure. Each road interval contributes its length multiplied by the mean of its endpoints. Missing intervals are never bridged.
5. Preserve the original ranks for inspection. The current comparison picks the first remaining future window from that order. The briefing shows its minimum minus the selected minimum only when both windows have complete coverage. AQI never enters the ranking.

[Journey engine details](docs/JOURNEY_ENGINE.md) · [REST API](docs/BACKEND_API.md) · [Frontend](docs/FRONTEND.md)

## How the assistant uses evidence

The backend loads one snapshot, checks the active departure and resolves references in the latest question. Direct questions such as regional AQI can be answered from a tool without inference. The assistant labels those answers accordingly. For an explanation, LangGraph.js can call four read-only tools.

| Tool | Evidence |
| --- | --- |
| get_trip_summary | Route, active departure, coverage and remaining preferred window |
| compare_departure_windows | Existing forecast windows, visibility and original ranks |
| get_checkpoint_forecast | Arrival, weather and regional US AQI for one checkpoint |
| get_data_status | Forecast sources, gaps, expiry and regional readings |

The default budget is two tool rounds and four calls. Only relevant prior user text can clarify a follow-up. Previous assistant text is checked for replay and excluded from model prompts. Model prose must cite existing evidence. The server supplies figures and timestamps. Validation can reduce errors but cannot prove every qualitative statement. See [agent workflow](docs/AGENTIC_AI.md).

## Run locally

Use Node.js 22.16 or a compatible Node 22 release, npm 10 and the single root lockfile.

```sh
npm ci
cp -n backend/.env.example backend/.env
```

Edit the **local** backend/.env. Replace the placeholders privately. Do not overwrite an existing configuration.

```dotenv
PORT=5000
STORAGE_PROVIDER=memory
ORS_API_KEY=<your-routing-key>
AI_PROVIDER=gemini
GEMINI_MODEL=<model-enabled-for-your-account>
GEMINI_API_KEY=<your-gemini-key>
AI_FALLBACK_ENABLED=false
```

Get routing access from [HeiGIT](https://api.heigit.org/) and optional Gemini access from [Google AI Studio](https://aistudio.google.com/). Live road analysis requires routing credentials. Local health, deterministic fixtures and automated tests need no cloud credentials.

```sh
npm run dev
```

Open http://localhost:5173. Vite proxies /api to http://127.0.0.1:5000. Restart after backend configuration changes. Keep credentials out of Git, browser variables, screenshots and logs.

## Test and build

```sh
npm test
npm run build
npm run demo:engine
```

Phase 7 local verification passed **237 tests across 19 files**, including the previous 217. The production Vite build passed. Chrome checked the fixture briefing and chat at 320, 375, 768 and 1440 CSS pixels. Tests mock AWS and inference. The demo uses synthetic geometry and forecasts. Live validation commands consume quota and are separate from regression tests.

## Update the existing deployment

Follow the [manual AWS and Netlify runbook](docs/REDEPLOY.md). Prepare the source ZIP with `python3 infrastructure/source-zip.py`. In CloudShell stage the source, lint and build SAM, verify the packaged handler and review the change set for the **existing** stack. Keep AllowedOrigin equal to the Netlify production origin. After the backend update, build the site with the actual HTTPS API Gateway origin.

```sh
VITE_API_BASE_URL="$API_BASE_URL" npm run build
```

Publish only the contents of frontend/dist to the existing Netlify project. Keep the API origin free of paths and trailing slashes. The client appends /api. Never put credentials in VITE variables. The original [Phase 6 guide](docs/AWS_DEPLOYMENT.md) documents AWS setup and an optional Amplify workflow.

## Limits and responsible use

- Modelled forecasts can miss localized fog and changes between sampled checkpoints. Visibility ranking cannot establish road safety or predict accidents. Check current advisories and actual conditions.
- ETAs exclude live traffic, stops and road closures. The prototype limits a route to 500 km and eight hours. The three-day forecast horizon can leave late arrivals uncovered.
- Regional US AQI differs from Indian AQI and street-level measurements. Missing data is shown explicitly.
- There are no authenticated user accounts. Treat temporary trip IDs as private. AI requests may send relevant journey context and questions to Google. Avoid personal details. The public API has rate limits and shared quotas. These do not cap total spending.

Future work includes evaluating forecast alignment against observations, testing multilingual follow-ups, adding authenticated trip access and verifying the optional Bedrock path when account access permits.

## Attribution and licences

Weather and geocoding use [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/). Regional air quality uses CAMS ENSEMBLE via Open-Meteo. Forecasts are sampled and time-aligned under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Routing © [openrouteservice.org](https://openrouteservice.org/) by HeiGIT. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). See [provider terms and credits](docs/API_VALIDATION.md#sources-and-attribution).

Direct dependency licences from the npm lockfile include MIT for React, React DOM, Vite, React's Vite plugin, Tailwind and its Vite plugin, Recharts, Express, Zod, LangGraph, LangChain Core, Vitest, Testing Library, jsdom and concurrently. Leaflet and dotenv use BSD-2-Clause. React Leaflet uses Hippocratic-2.1. Lucide React declares ISC. AWS SDK v3 clients, Google GenAI and CodeGenie serverless-express use Apache-2.0. Review each package's distributed notices before redistribution.

OpenAI Codex and ChatGPT assisted with implementation, troubleshooting, test design and documentation. The runtime assistant uses the configured backend AI provider.
