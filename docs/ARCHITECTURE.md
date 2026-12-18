# WinterShield AI architecture

Phase 1 provides a local connection check and a separate command for testing real travel data. Opening the frontend does not request weather or spend routing quota.

## Local setup

Use Node.js 22.16 and npm 10, the versions used for development. From the repository root, run `npm ci` on a fresh clone. Both workspaces use the root lockfile.

For live routing, copy `backend/.env.example` to `backend/.env` only if the local file does not already exist. Set `ORS_API_KEY` there. Leave AWS and AI settings blank for Phase 1. No keys are needed to start the servers or run tests.

| Root command | What it does | Provider quota |
| --- | --- | --- |
| `npm run dev` | Starts Vite and Express with concurrently. Stop both with Ctrl+C. | None |
| `npm run test` | Runs Vitest with mocked providers and local Express requests. | None |
| `npm run build` | Builds the React frontend into `frontend/dist/`. | None |
| `npm run validate:apis` | Runs the [live validation workflow](API_VALIDATION.md) without starting either server. | Uses live requests |

## Browser connection check

1. Open http://localhost:5173. React requests `/api/health` on load and when you press the retry button.
2. Vite forwards `/api` requests to http://127.0.0.1:5000. Keep the backend port and proxy target in sync.
3. Express validates the empty query with Zod. A successful response contains `status` set to `ok`, the application name and a UTC timestamp. Unexpected query parameters return HTTP 400. Unknown routes return HTTP 404.
4. The green Connected indicator confirms that the backend responded. It says nothing about provider availability or travel conditions.

The Vite proxy runs during development. The static build does not include Express or a production proxy.

## Backend responsibilities

| Path | Responsibility |
| --- | --- |
| `backend/src/server.js` | Loads local settings and starts the HTTP listener. |
| `backend/src/app.js` | Configures Express independently of startup so tests can use an ephemeral port. |
| `routes/`, `controllers/`, `middleware/`, `schemas/` under `backend/src/` | Map requests to handlers, validate inputs and return consistent errors. |
| `backend/src/services/` | Normalize city matches, driving geometry and hourly forecasts. The shared forecast helper checks units and UTC alignment. |
| `backend/src/utils/http.js` | Uses native Node.js fetch, timeouts, bounded retries and Zod response checks. |
| `backend/scripts/validate-apis.js` | Calls services directly and prints a validation report. The services are not exposed as public HTTP routes. |

## Phase 2 journey engine

The [Journey Intelligence Engine](JOURNEY_ENGINE.md) is a backend module. It samples road geometry, estimates checkpoint arrival times and compares visibility across departure windows using two shared forecast batches. The browser still calls only the health endpoint.

| Root command | Purpose | Provider quota |
| --- | --- | --- |
| `npm run demo:engine` | Reproducible synthetic journey | None |
| `npm run validate:engine` | Full Panipat to Chandigarh engine check | Live calls |

## Later phases

Leaflet, React Leaflet and Recharts are planned for the interface. The core must work when AI is unavailable. LangGraph.js will limit tool calls, with Bedrock and a Gemini fallback explaining computed results.

The planned AWS stack includes Amplify, API Gateway, Lambda, DynamoDB, CloudWatch and SAM. No AWS resources were deployed in Phase 1. Future AWS clients should use the standard credential provider chain.

## Development credits

The frontend uses React, React DOM, Vite, the React Vite plugin, Tailwind CSS and its Vite plugin. The backend uses Node.js ES modules, Express, dotenv and Zod. npm workspaces, concurrently and Vitest support development. OpenAI Codex assisted with implementation, testing and documentation. See [API sources and credits](API_VALIDATION.md#sources-and-attribution) for data providers.
