# WinterShield AI

A winter road travel project for India built for WeMakeDevs x AWS Winter Hacks 2026. The backend samples a driving route, estimates arrivals and compares forecast visibility across departure windows. Regional US AQI is displayed separately. Forecasts cannot guarantee road safety.

Phase 4 adds a React planner and interactive report to the local REST API. Select two location suggestions, choose a departure in IST and click **Analyze Journey**. Switch windows in the report to compare the same road route without requesting fresh forecasts. Phase 5 adds an optional [AI briefing and assistant](docs/AGENTIC_AI.md). Open a report and select **Generate briefing** or **Ask about this journey**. Only explicit actions request inference. When AI is unavailable, the report remains usable and the assistant labels its deterministic summary. Phase 6 prepares DynamoDB storage and a serverless deployment. See the [CloudShell and Amplify guide](docs/AWS_DEPLOYMENT.md) for manual deployment, verification and cleanup. No stack has been deployed as part of preparation.

![WinterShield AI journey planner](docs/screenshots/planner.png)

[Desktop report](docs/screenshots/report.png) · [Mobile report](docs/screenshots/mobile.png) · [Frontend guide](docs/FRONTEND.md)

These screenshots show a sample run on 18 December 2026. Forecasts change over time.

## Start locally

Use Node.js 22.16 and npm 10, the tested versions. From the repository root on a fresh clone, run

```sh
npm ci
cp -n backend/.env.example backend/.env
npm run dev
```

Open http://localhost:5173. The Vite proxy forwards `/api` to http://127.0.0.1:5000. Stop both servers with Ctrl+C. The health check and offline tests work without credentials.

For live road analysis, get a Standard key from [HeiGIT](https://api.heigit.org/), set `ORS_API_KEY` only in `backend/.env` and restart. Never commit that file. Keep trip IDs private. Anyone with an ID can read that temporary snapshot.

## Verify changes

| Command | Purpose |
| --- | --- |
| `npm test` | Vitest with local HTTP and mocked providers |
| `npm run build` | Production frontend build |
| `npm run demo:engine` | Offline fixture demonstration |
| `npm run validate:backend` | Live REST smoke check against a running backend |
| `npm run validate:engine` | Live engine check without HTTP endpoints |
| `npm run validate:ai` | Bounded live AI check with a synthetic journey |
| `npm run validate:apis` | Live provider checks without the engine |

The last four commands consume provider quota. Choose the check that covers the change. The [Postman collection](docs/WinterShield_AI.postman_collection.json) is another way to exercise the running backend.

## Documentation and credits

- [Backend API](docs/BACKEND_API.md) covers requests, status codes, environment settings, temporary storage and Postman.
- [Architecture](docs/ARCHITECTURE.md) covers React, Vite, Tailwind CSS, Express, Zod, dotenv, npm workspaces, concurrently and Vitest.
- [Journey engine](docs/JOURNEY_ENGINE.md) explains route sampling, forecast alignment and ranking.
- [Provider credits and limitations](docs/API_VALIDATION.md) covers GeoNames, Open-Meteo, CAMS and routing data. © openrouteservice.org by HeiGIT | Map data © OpenStreetMap contributors.

OpenAI Codex assisted with implementation, tests and documentation. Newman was used to check the Postman collection against fixtures.
