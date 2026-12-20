# API validation

Use `npm run test` for routine checks. Run `npm run validate:apis` from the repository root only when a live provider check is needed. It works without the development servers and reads `backend/.env`. Obtain a Standard key from the [HeiGIT dashboard via Signup](https://api.heigit.org/) for routing. Never paste the key into reports or commit the local file.

## Amplify migration

Public HTTP checks on 20 December 2026 used [Amplify](https://wintershield-frontend.amplify.app) and the [API Gateway health endpoint](https://7mh6eee05j.execute-api.eu-north-1.amazonaws.com/api/health). No routing, forecast or model calls were made in these checks.

| Check | Observed result |
| --- | --- |
| Frontend | HTML, entry JavaScript and CSS returned HTTP 200. The bundle contained the expected API Gateway origin. |
| Health with Amplify Origin | HTTP 200, WinterShield application response, `status: ok` and the exact Amplify CORS origin. |
| Preflight for `POST /api/trips/analyze` | HTTP 204 with the Amplify origin, POST and Content-Type allowed. |
| Same preflight from the previous Netlify origin | HTTP 204 without permission for that origin. HTTP status alone does not establish browser access. |

The project owner separately confirmed a journey and Gemini reply on Amplify. The configured model is `gemini-3.5-flash-lite`. These checks do not establish the deployed commit, the live stack parameter values or Bedrock availability. See the [release procedure](REDEPLOY.md) to repeat them.

## How the check works

A complete successful run normally sends five requests. Only the driving request uses the ORS key.

| Step | Provider and request | Checks |
| --- | --- | --- |
| 1–2 | Two [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) searches | English results filtered to India. Verify Panipat in Haryana and Chandigarh in Chandigarh before using coordinates. |
| 3 | One [HeiGIT openrouteservice](https://api.heigit.org/) POST to `https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson` | Send longitude before latitude. Require a GeoJSON LineString, positive meters and seconds, and an interior vertex for sampling. |
| 4 | One [Open-Meteo weather](https://open-meteo.com/en/docs) batch | Visibility in meters, temperature in °C, relative humidity in percent, WMO code, precipitation in mm and wind speed in km/h. |
| 5 | One [Open-Meteo air quality](https://open-meteo.com/en/docs/air-quality-api) batch | PM2.5 and PM10 in µg/m³ and US AQI. |

Both forecasts request three GMT calendar days in Unix seconds. Validation checks 72 consecutive hourly timestamps from midnight, matching array lengths, units and matching start times within each batch. The services convert timestamps to UTC ISO strings. Missing visibility remains null. Zero is a valid value.

## Reading the report

- **PASS** means the service checks succeeded. Forecast checks require at least one numeric visibility or US AQI value at each sampled location. Read the counts to detect partial coverage.
- **FAIL** sets the process exit code to 1. Other independent checks continue. For HTTP 401 or 403, verify the key and account permissions locally. For 429, wait for quota recovery.
- **SKIPPED** means no request was made for that step. A missing routing key skips routing and still allows forecasts at verified cities. A skip alone does not cause a nonzero exit code. No straight line substitutes for road geometry.

Each attempt has an eight-second timeout. A temporary GET failure can trigger one retry after 300 ms. POST requests, HTTP 429 and responses with Retry-After are not automatically retried.

## Historical live run

On 18 December 2026, Task 6 verified a Panipat to Chandigarh driving route of 161.0 km with an estimated duration of 122 minutes and 823 vertices. The middle vertex by index is a sample point. Its position does not imply half the trip time or distance.

| Location | Latitude | Longitude | Visibility hours | US AQI hours |
| --- | ---: | ---: | ---: | ---: |
| Panipat | 29.38747 | 76.96825 | 72/72 | 72/72 |
| Route point | 30.25078 | 76.852961 | 72/72 | 72/72 |
| Chandigarh | 30.73629 | 76.7884 | 72/72 | 72/72 |

These counts describe one forecast run. Future coverage can change. Forecast grid points can differ from requested coordinates. Regional US AQI forecasts use a different scale from Indian AQI and do not represent street-level sensor observations. Forecasts and estimated route durations cannot guarantee road safety.

## Sources and attribution

Keep visible credits with displayed data, including maps and charts. Credit the providers and identify changes such as UTC conversion, sampling and summarized counts.

- Weather data by [Open-Meteo](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Review the [data licence](https://open-meteo.com/en/license) and [API usage terms](https://open-meteo.com/en/terms) before public or commercial use.
- Location data from [GeoNames](https://www.geonames.org/) via [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api).
- Air quality forecasts from CAMS via Open-Meteo. Include the CAMS ENSEMBLE credit and Open-Meteo link specified in the [air quality attribution guidance](https://open-meteo.com/en/docs/air-quality-api).
- © [openrouteservice.org](https://openrouteservice.org/) by HeiGIT | Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). See the [routing attribution terms](https://openrouteservice.org/terms-of-service/).
