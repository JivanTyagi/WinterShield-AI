# WinterShield AI

[![Test and build](https://github.com/JivanTyagi/WinterShield-AI/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JivanTyagi/WinterShield-AI/actions/workflows/ci.yml)

**[Try the live demo ↗](https://wintershield-frontend.amplify.app/) · [Watch demo video ↗](https://youtu.be/UsM2H41-2TA) · [Judge walkthrough](docs/DEMO.md)**

WeMakeDevs × AWS Winter Hacks 2026 · Road travel in India

**Would leaving an hour later improve visibility on the way to Chandigarh?** A city forecast tells you what to expect in Panipat at departure. WinterShield AI checks the forecast along the driving route at each estimated arrival time, then compares up to five departures on that same route.

[![Panipat to Chandigarh report showing the route, a checkpoint forecast and five departure options](docs/screenshots/report-overview.png)](docs/screenshots/report.png)

*Historical forecast captured on 18 December 2026.* [View the full desktop report](docs/screenshots/report.png)

[Demo video](#demo-video) · [Quick demo](#quick-demo) · [Architecture](#architecture) · [Run locally](#run-locally) · [Verification](#verification) · [Hackathon submission](docs/HACKATHON_SUBMISSION.md)

## Demo video

Watch WinterShield AI in action: route-based weather forecasts, departure comparisons and AI-powered travel insights.

[![Watch the WinterShield AI demo on YouTube](https://img.youtube.com/vi/UsM2H41-2TA/hqdefault.jpg)](https://youtu.be/UsM2H41-2TA)

[Watch the full demo on YouTube ↗](https://youtu.be/UsM2H41-2TA)

## Quick demo

Explore the [live site](https://wintershield-frontend.amplify.app/) in about **80 seconds**. Provider response times may vary.

| Time | Action | What to look for |
| --- | --- | --- |
| 0–20 s | Select **Panipat, Haryana** and **Chandigarh** from the suggestions. Pick a time about three hours ahead in IST and two hours of flexibility. | A departure far enough ahead to include earlier alternatives. |
| 20–40 s | Click **Analyze Journey**. Select a marker on the road line. | Compare its estimated arrival and forecast visibility with the matching checkpoint row. |
| 40–60 s | Select a different departure in the comparison. | The route stays fixed while arrival times, visibility and regional US AQI update. Look for the lowest available visibility and any gaps. |
| 60–80 s | Choose **Generate briefing** or ask **What about regional US AQI?** | Check the source label and evidence. When inference is unavailable, the saved report still works. |

**Google Gemini** (`gemini-3.5-flash-lite`) powers the assistant. The optional Amazon Bedrock adapter is currently unavailable due to AWS token throttling. Journey analysis and departure comparisons work without AI.

## Screenshots

### Desktop planner

![Journey planner with city search, IST departure time and two hours of flexibility](docs/screenshots/planner.png)

### Mobile experience

The desktop report shows the requested 8:30 PM departure. In the mobile report, selecting 6:30 PM updates the journey summary and checkpoint forecasts for the same route.

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" width="375" alt="Journey overview for the 6:30 PM departure with eight checkpoints and full visibility coverage">
</p>

<p align="center">
  <img src="docs/screenshots/mobile-departures.png" width="375" alt="Five departure windows with the 6:30 PM option selected and the requested 8:30 PM option marked">
  <img src="docs/screenshots/mobile-route.png" width="375" alt="Route map and forecast for checkpoint 4 at the estimated 7:19 PM arrival">
</p>

[View the full mobile report](docs/screenshots/mobile.png) · [See the AI-disabled briefing using synthetic test data](docs/screenshots/briefing-fixture.png)

The planner and reports were captured on 18 December 2026. All times are IST. These historical forecasts do not describe current road conditions.

## Architecture

```mermaid
flowchart TD
    Browser[Browser]
    Browser -->|Map tiles| OSM[OpenStreetMap]
    subgraph AWS["AWS · Europe (Stockholm)"]
      Hosting[AWS Amplify Hosting · React and Vite] -->|Prebuilt static site| Browser
      Gateway[API Gateway HTTP API] --> Lambda[Lambda · Node.js and Express]
      Lambda --> Trips[(DynamoDB snapshots)]
      Lambda --> Cache[(DynamoDB forecast cache and quotas)]
      Lambda --> Params[Systems Manager Parameter Store]
      Lambda --> Logs[CloudWatch Logs]
      Gateway --> Logs
      Role[IAM execution role] -.-> Lambda
    end
    Browser -->|HTTPS| Gateway
    Lambda -->|Driving route| ORS[openrouteservice]
    Lambda -->|Locations and forecasts| Forecasts[Open-Meteo · GeoNames · CAMS]
    Lambda -->|Bounded LangGraph workflow| Gemini[Google Gemini]
```

| AWS service | Purpose in WinterShield AI |
| --- | --- |
| AWS Amplify Hosting | Serves the prebuilt frontend uploaded as a ZIP, separately from the backend stack. |
| Amazon API Gateway | Routes six HTTP endpoints, handles browser preflight and throttles public requests. |
| AWS Lambda | Runs Express, the deterministic comparison engine and the optional assistant on Node.js 22. |
| Amazon DynamoDB | Stores expiring snapshots, provider cache records and atomic daily usage counters in two on-demand tables. |
| AWS Systems Manager Parameter Store | Supplies encrypted routing and model credentials to the backend during initialization. |
| AWS IAM | Grants the Lambda role scoped permissions for the tables, parameters and log streams. |
| Amazon CloudWatch Logs | Records operational events such as route pattern, status, latency and cache outcomes. |
| AWS SAM and AWS CloudFormation | Build the Lambda artifact and define the backend resources for reviewed stack updates. |

The browser calls API Gateway directly. Lambda handles provider requests. No model is needed for route calculations, forecast alignment or departure ranking.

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
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<your-gemini-key>
AI_FALLBACK_ENABLED=false
```

Get routing access from [HeiGIT](https://api.heigit.org/) and optional Gemini access from [Google AI Studio](https://aistudio.google.com/). Live road analysis requires routing credentials. Local health, deterministic fixtures and automated tests need no cloud credentials.

```sh
npm run dev
```

Open http://localhost:5173. Vite proxies /api to http://127.0.0.1:5000. Restart after backend configuration changes. Keep credentials out of Git, browser variables, screenshots and logs.

## Verification

```sh
npm test
npm run build
npm run demo:engine
```

| Local release check · 20 December 2026 | Result |
| --- | --- |
| Vitest | 237 tests passed across 19 files |
| Vite production frontend | Build passed with the production API origin. The prebuilt ZIP passed integrity and root layout checks. |

[Amplify verification](docs/API_VALIDATION.md#amplify-migration) covers public assets, backend health and CORS. The project owner also confirmed a journey and Gemini reply on Amplify. The deployed Git revision remains unverified.

The automated suite mocks external providers. The engine demo is synthetic. Earlier Phase 7 browser checks used a fixture at 320, 375, 768 and 1440 CSS pixels. Historical provider results in the guides are separate from these offline checks. Live validation commands can consume provider quota.

## Deployment and technical guides

Follow the [manual Amplify ZIP and SAM runbook](docs/REDEPLOY.md). The static site and backend have separate releases. Netlify is the previous host and a rollback option. Production CORS allows one frontend origin at a time.

- [System architecture](docs/ARCHITECTURE.md) and [AWS controls and cleanup](docs/AWS_DEPLOYMENT.md)
- [Journey engine](docs/JOURNEY_ENGINE.md), [forecast validation](docs/API_VALIDATION.md) and [REST API](docs/BACKEND_API.md)
- [Frontend](docs/FRONTEND.md), [assistant](docs/AGENTIC_AI.md) and [public security review](docs/PHASE7_AUDIT.md)
- [Hackathon submission](docs/HACKATHON_SUBMISSION.md) and [judge walkthrough](docs/DEMO.md)

## Limits and responsible use

- Modelled forecasts can miss localized fog and changes between sampled checkpoints. Visibility ranking cannot establish road safety or predict accidents. Check current advisories and actual conditions.
- ETAs exclude live traffic, stops and road closures. The prototype limits a route to 500 km and eight hours. The three-day forecast horizon can leave late arrivals uncovered.
- Regional US AQI differs from Indian AQI and street-level measurements. Missing data is shown explicitly.
- There are no authenticated user accounts. Treat temporary trip IDs as private. AI requests may send relevant journey context and questions to Google. Avoid personal details. The public API has rate limits and shared quotas. These do not cap total spending.

Future work includes evaluating forecast alignment against observations, testing multilingual follow-ups, adding authenticated trip access and verifying the optional Bedrock path once token throttling is resolved.

## Attribution and licences

Weather and geocoding use [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/). Regional air quality uses CAMS ENSEMBLE via Open-Meteo. Forecasts are sampled and time-aligned under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Routing © [openrouteservice.org](https://openrouteservice.org/) by HeiGIT. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). See [provider terms and credits](docs/API_VALIDATION.md#sources-and-attribution).

Direct dependency licences from the npm lockfile include MIT for React, React DOM, Vite, React's Vite plugin, Tailwind and its Vite plugin, Recharts, Express, Zod, LangGraph, LangChain Core, Vitest, Testing Library, jsdom and concurrently. Leaflet and dotenv use BSD-2-Clause. React Leaflet uses Hippocratic-2.1. Lucide React declares ISC. AWS SDK v3 clients, Google GenAI and CodeGenie serverless-express use Apache-2.0. Review each package's distributed notices before redistribution.

OpenAI Codex and ChatGPT assisted with implementation, troubleshooting, test design and documentation. The runtime assistant uses the configured backend AI provider.
