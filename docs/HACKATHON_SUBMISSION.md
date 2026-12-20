# WinterShield AI

**WeMakeDevs × AWS Winter Hacks 2026** · Road journeys in India · [Live demo](https://wintershield-frontend.amplify.app/)

## The problem

A traveller deciding when to leave Panipat for Chandigarh may know the forecast in each city and still have no idea what the forecast looks like halfway there at the expected arrival time. A later departure changes the forecast hour at every point along the road. Comparing options by hand is difficult, especially when forecasts have gaps.

## The experience

Choose two Indian locations, a departure in IST and up to two hours of flexibility. WinterShield AI plots an actual driving route and compares up to five departure windows. Select a row to update the map, chart and checkpoint estimates together. Ask where forecast visibility is lowest or what regional US AQI values are available. Each answer identifies its source and supporting facts.

## What we built

Our contribution is the comparison engine and its connection to an evidence-based assistant. We sample geometry returned by openrouteservice, estimate arrival offsets, and reuse the same hourly forecast batches for each departure. Between adjacent forecast hours, the lower visibility is used only when both readings exist. Incomplete windows remain inspectable and unranked.

Among complete windows the engine maximizes minimum visibility, then distance-weighted mean visibility. Ties favour the smallest schedule change, then the earlier time. The briefing compares the selected departure with the highest-ranked remaining future window. Regional US AQI stays separate. Drivers can see what changed, where and by how much.

LangGraph.js limits an assistant to four read-only tools bound to one saved trip. The model explains retrieved evidence. The server computes values, checks references and can answer directly from the report. An unrelated city question receives a scope redirect. A missing model leaves the core report usable.

## AWS integration and deployment

The existing React/Vite frontend runs on AWS Amplify Hosting from a prebuilt ZIP. In Stockholm, API Gateway HTTP API routes requests to an Express application on Lambda. DynamoDB stores compressed snapshots and forecast cache entries with expiry checks. Atomic counters enforce shared daily quotas. Systems Manager Parameter Store supplies SecureStrings through the execution role. CloudWatch records route patterns, status and timing. SAM and CloudFormation describe the infrastructure.

Google Gemini (`gemini-3.5-flash-lite`) is the active provider. The optional Amazon Bedrock integration is implemented and currently unavailable due to AWS token throttling. See [deployment checks](API_VALIDATION.md#amplify-migration) for the evidence and its limits.

## Evidence and limits

The [local release checks](../README.md#verification) include a regression for asking about Delhi after Panipat. In earlier Phase 7 checks, Chrome verified the production build with a synthetic report on phone and desktop layouts. These checks used mocked providers. They do not certify the deployed revision.

The application uses regional forecasts and estimated travel times. It cannot observe a road, predict an accident or guarantee safety. Trip IDs are temporary access capabilities. The demo has no authenticated accounts. Forecasts can be missing or wrong, and qualitative AI explanations still need scrutiny.

[Judge walkthrough](DEMO.md) · [Screenshots, credits and AI development disclosure](../README.md) · [Provider attribution](API_VALIDATION.md#sources-and-attribution)
