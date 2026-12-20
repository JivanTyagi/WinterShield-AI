# Journey planner and report

## Local setup

Follow the [root setup](../README.md#run-locally) and open http://localhost:5173. The only startup request is the backend health check. Select suggestions for both endpoints, set the departure and flexibility, then choose **Analyze Journey**. A new analysis can consume provider quota.

Leave `VITE_API_BASE_URL` unset for the Vite proxy. For a separate backend, set it in `frontend/.env.local` to the public origin, such as `http://127.0.0.1:5000`, without an `/api` suffix. Allow the exact browser origin in the backend's `FRONTEND_ORIGINS`. Restart the servers after configuration changes and rebuild for production. Vite embeds public settings in the bundle. Keep all credentials in the backend. For AWS Amplify Hosting, set `VITE_API_BASE_URL=https://7mh6eee05j.execute-api.eu-north-1.amazonaws.com` during the local build. Upload the contents of `frontend/dist` as a prebuilt ZIP. Changing a hosting variable alone cannot update the compiled JavaScript. Follow the [manual deployment workflow](REDEPLOY.md).

## React state and requests

| Module under frontend/src | Responsibility |
| --- | --- |
| App.jsx and components/layout/Header.jsx | Switch between planning and reports, preserve edits, show connection status and open the methodology dialog. |
| components/journey | JourneyForm holds both selected locations and departure controls. LocationAutocomplete waits 300 ms after typing at least two characters, cancels stale searches and clears the selected object on edits. Swapping exchanges both objects. |
| services/api.js | Call the [REST API](BACKEND_API.md), apply a timeout, check responses and surface errors. |
| hooks/useJourney.js | Prevent duplicate submissions, cancel pending work and manage loading, errors, analysis and snapshot state. |
| components/dashboard | Dashboard shares the active departure and checkpoint across Comparison, RouteMap, Charts and Timeline. Sources explains attribution and limitations. |
| utils/format.js | Format Indian time, weather codes, units and unavailable values. |

The header calls `GET /api/health`. Search uses `GET /api/locations?q=…`. Analysis sends the selected locations and journey settings to `POST /api/trips/analyze`. The planner interprets the date and time as IST within the next 48 hours. It attaches the +05:30 offset before converting to UTC ISO format. For example, 20:30 IST on 18 December 2026 becomes 15:00 UTC that day. Display formatting uses Asia/Kolkata regardless of browser timezone.

Only the latest trip ID goes into session storage when available. **View last saved journey** explicitly retrieves the original snapshot with `GET /api/trips/:id`. Keep this ID private. Anyone with it can retrieve the report until expiry, eviction or server restart. Cancelling a browser request cannot guarantee that the server has stopped provider work.

## Reading the report

- Comparison uses server rankings and coverage. Incomplete windows remain identifiable. Changing departure selects an existing candidate by timestamp and updates the metrics, checkpoint arrivals, popup, table and charts together.
- React Leaflet draws the supplied GeoJSON road line. Markers represent samples. The route stays fixed across departures. The table remains useful when tiles fail.
- Recharts plots visibility and regional US AQI against route distance. Checkpoint details include PM2.5 and PM10. Missing samples leave gaps. Zero remains a reading. Air quality has no effect on visibility ranking.
- Arrival estimates omit live traffic. Forecast samples cannot establish actual road conditions between checkpoints or guarantee safety. Regional air forecasts do not measure street-level exposure.

## Interaction and performance

Use Tab to move between controls, arrows and Enter to choose a suggestion, and Escape to dismiss suggestions or the methodology dialog. Labels, status messages and table values supplement marker colors and chart tooltips. The planner stacks on narrow screens. Scroll the checkpoint table horizontally on a phone. Dashboard and chart code load separately so the initial planner avoids loading the full report bundle.

## Verification

Run `npm test` and `npm run build` from the root. Vitest, jsdom and React Testing Library exercise the UI in `tests/frontend.test.jsx` with mocked requests and map/chart components. Keep the fetch guard on. Browser checks cover real rendering.

**Historical Phase 4 run.** On 18 December 2026, headless Chrome with a Los Angeles timezone submitted Panipat to Chandigarh at 20:30 IST. The live report showed 161 km, eight checkpoints and five complete departure windows. Selecting 18:30 IST changed minimum visibility from 5,620 m to 6,100 m. Both chart paths, the checkpoint popup and table updated with no new API request. The road line stayed fixed. Reopening the saved report used one snapshot request.

Widths of 1440, 1024, 768 and 375 CSS pixels showed no page overflow. Leaflet cancelled four tile requests during resizing and the final map rendered. A separate browser fixture exercised partial coverage, missing and zero visibility, unavailable AQI, no preferred window and blocked tiles. Those cases were simulated. See the [screenshots](../README.md#screenshots).

## Credits and limits

React, Vite, Tailwind CSS, Lucide React, Leaflet, React Leaflet and Recharts power the interface. OpenAI Codex assisted development and testing. See [data credits](API_VALIDATION.md) and [Open-Meteo weather codes](https://open-meteo.com/en/docs).

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The browser requests visible tiles directly from tile.openstreetmap.org, revealing the viewed area to the tile service. Preserve attribution, browser caching and referrer headers. Follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Avoid bulk downloads and offline prefetching. Public tiles have no availability guarantee. Review hosting before scaling.
