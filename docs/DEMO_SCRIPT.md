# WinterShield AI · 2 minute 50 second demo

Before recording, verify the revision on the [live site](https://wintershield-ai.netlify.app/). Show Phase 7 features only after release or label the local build clearly. Prepare a recent report with at least two future windows. Open the matching AWS stack's CloudFormation Resources tab and a sanitized CloudWatch request record. Hide identifiers, URLs with trip IDs, account details and notifications. Never open parameter values or environment files on camera.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:15 | Journey planner | “If I leave Panipat now, what visibility is forecast halfway to Chandigarh when I actually get there? Starting-city weather alone leaves that question open.” |
| 0:15–0:40 | Select both suggestions, a future IST departure and flexibility. Open the prepared report if analysis is slow. | “We use the driving route and estimate when the car reaches each checkpoint. The same forecast batches let us compare several departure times.” |
| 0:40–1:10 | Select a marker, find the matching arrival in the table and switch to another departure. | “Watch the arrival and visibility change together. We compare the lowest forecast visibility first. Only complete windows qualify. The weighted mean breaks ties. Regional US AQI has its own chart.” |
| 1:10–1:35 | Generate the briefing. Point to the actual selected minimum, remaining window, difference and lowest checkpoint. | “These values come from the engine. The assistant explains the saved evidence. Missing readings stay unknown.” If no comparison exists, explain the displayed limitation. |
| 1:35–2:00 | Ask “What about regional US AQI?” and show the values and tool label. Ask “What is Delhi in one line?” on the Panipat–Chandigarh trip. | “The assistant can read this trip only. It redirects unrelated questions. The source badge tells us whether a model or the report answered.” |
| 2:00–2:35 | Show AWS stack resources and one sanitized log entry from the demo. | “Netlify serves the interface. API Gateway calls Lambda. DynamoDB holds expiring snapshots and shared usage counters. Parameter Store supplies the keys. CloudWatch shows request status and latency. Gemini is our active model provider.” |
| 2:35–2:50 | Return to the route and coverage panel. | “WinterShield AI compares forecast conditions along the road. It helps travellers understand uncertainty and schedule trade-offs. It cannot guarantee road safety.” |

If inference fails, show the labelled deterministic summary. If an external service is unavailable, use the prepared snapshot and state when it was generated. Do not present fixture data as a live result. Leave the final ten seconds as a buffer.
