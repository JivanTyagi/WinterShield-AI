# Journey briefing and assistant

## Phase 7 conversation and briefing

The backend resolves city names against the two endpoints, checkpoint numbers against the actual checkpoint array and clock times against saved IST departures. A scoped redirect, regional US AQI lookup or relative departure comparison can be served directly. The deterministic-fallback source covers direct report answers and provider failures. Only actual tool executions are listed. Regional data status lookups can return the selected window’s individual US AQI values, including nulls.

The model gets the current question and, for a follow-up, at most the relevant prior user question. Previous assistant prose is never evidence. Exact replay, mismatched checkpoint calls, unsupported citations and unsafe claims lead to a report-based response. English reference matching is heuristic. Ambiguous questions may need a more explicit city, checkpoint or IST time.

Briefing sections come from saved metrics. The server selects the first still-future window in the original ranking. Cache keys include that choice and whether the selected window has elapsed. A boundary crossed during inference returns 409 WINDOW_ELAPSED. The dashboard marks past rows and refreshes its comparison locally. The visible summary remains available if no model is configured.

## Gemini primary

Production uses Google Gemini with `GeminiModel=gemini-3.5-flash-lite` in SAM. For the same local model use `GEMINI_MODEL=gemini-3.5-flash-lite`. AWS token throttling currently prevents use of the optional Amazon Bedrock adapter. The [Amplify migration checks](API_VALIDATION.md#amplify-migration) are separate from the historical provider runs below.

In the ignored `backend/.env`, set `AI_PROVIDER=gemini`, `AI_FALLBACK_ENABLED=false`, `GEMINI_MODEL` and `GEMINI_API_KEY`. Restart the backend. This sends the necessary journey facts, question and recent history to Google on explicit AI requests. The primary selection is independent of the fallback setting. Gemini mode never attempts Bedrock, including when credentials are missing or the model fails. The dashboard can still show a deterministic summary.

Run `npm run validate:ai` to test a synthetic briefing and a bounded checkpoint tool conversation. This uses live inference and can incur charges. **Historical Phase 5 result.** On 19 December 2026 the Gemini briefing passed in 1,888 ms and the full check passed in 3,271 ms. The checkpoint tool returned the expected regional US AQI of 70 for the fixture. Bedrock was skipped. For the current test total, see [release verification](../README.md#verification).

## Optional Bedrock setup after access is restored

Use Node 22.16 and the root lockfile. Run `npm ci` on a fresh clone. Keep any existing `backend/.env`. Once throttling is resolved and access is verified, change only `AI_PROVIDER` to `bedrock` and restart. An unset provider also defaults to Bedrock for backward compatibility. The preserved settings are

```dotenv
AI_PROVIDER=bedrock
AWS_REGION=eu-north-1
BEDROCK_MODEL_ID=amazon.nova-lite-v1:0
AI_FALLBACK_ENABLED=false
```

1. In the [Bedrock console](https://eu-north-1.console.aws.amazon.com/bedrock/home?region=eu-north-1) select Stockholm, open API keys and generate a **short-term** key. The identity needs permission to invoke the model. Paste only the key value into the local backend variable `AWS_BEARER_TOKEN_BEDROCK`. Do not send the value in chat or commit it.
2. Restart `npm run dev` after editing. Shell variables take precedence over dotenv. [AWS short-term keys](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys-generate.html) are regional and expire with the session or after 12 hours at the latest.
3. Alternatively leave the token unset and use an existing AWS profile, temporary session or execution role through the SDK default credential chain. No access keys are created. Keep the token out of Lambda configuration.
4. Run `npm run validate:ai` only when live verification is needed. Bedrock gets a small text check and Gemini gets a briefing check. Each provider gets that first check and, on success, up to two model turns for one checkpoint tool and its evidence. These can incur charges. The synthetic journey uses no external road or forecast calls. Skipped tool checks cannot verify model access.

The installed [Bedrock runtime SDK](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/bedrock-runtime/command/ConverseCommand/) 3.1193.0 supports HTTP bearer signing. The local adapter explicitly prefers bearer auth with a supplied token. Otherwise it prefers SigV4. An offline transport test checks both paths with dummy identities. See [Bedrock API keys](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys-use.html). The [Nova Lite model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-lite.html) lists Stockholm and client-side tools. The configured ID uses standard on-demand inference. No automatic region changes, cross-region profiles, provisioned capacity or AWS deployment occur.

For a validation error, check the exact region, direct ID, current session, model access and account eligibility. Try a fresh Stockholm short-term key or an existing authorized profile. The service deliberately suppresses raw SDK errors. Only a successful live check confirms access.

## Optional Gemini fallback

With Bedrock primary, set `AI_FALLBACK_ENABLED=true`, `GEMINI_MODEL` and `GEMINI_API_KEY` on the backend only. This authorizes sending the necessary journey context, question and recent conversation to Google after an eligible operational failure. The validation command tests each enabled provider separately. The assistant never uses fallback to bypass refusals. Each provider restarts with the original validated input. [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) uses original content parts including [thought signatures](https://ai.google.dev/gemini-api/docs/thought-signatures). [Converse tools](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.html) use the original assistant message and matching toolUseId values.

## Workflow

The [HTTP routes](BACKEND_API.md#optional-ai-requests) validate input and retrieve a private saved snapshot. The server binds a single analysed departure and builds compact evidence. No route geometry, trip UUID or raw hourly series is included in the generated context. Users should avoid entering sensitive details in questions. Location names and history are untrusted.

```mermaid
flowchart TD
  A[Validate request and retrieve trip] --> B{Cached briefing?}
  B -->|Yes| Z[Return response]
  B -->|No| H{Direct report answer?}
  H -->|Yes| Z
  H -->|No| C[Invoke model]
  C -->|Authorized calls| D[Check budgets and run read-only tools]
  D -->|Native results| C
  C -->|Eligible Bedrock failure and fallback enabled once| G[Restart with Gemini]
  G --> C
  C -->|Text| E[Validate answer and evidence]
  E -->|Accepted| Z
  C -->|Refusal or unavailable| F[Labelled deterministic response]
  D -->|Invalid or limit reached| F
  E -->|Rejected| F
  F --> Z
```

[LangGraph.js](https://docs.langchain.com/oss/javascript/langgraph/graph-api) StateGraph tracks question, history, summary, deadline, provider index, native messages, tool results, evidence, calls, rounds, error and answer. The graph closes over the server snapshot. Only four Zod-validated tools are permitted.

| Tool | Evidence |
| --- | --- |
| get_trip_summary | Route totals, requested, selected and preferred windows, coverage |
| compare_departure_windows | Existing rankings, reasons and visibility metrics for analysed timestamps |
| get_checkpoint_forecast | Selected checkpoint ETA, weather, visibility, regional US AQI and status |
| get_data_status | Sources, retrieval times, ETA method, gaps, limitations and expiry |

The prompt requests short qualitative JSON. The validator requires known evidence IDs, checks final tool citations and filters numeric claims, unsafe guarantees, markup and links. The application renders metrics and IST times from trusted records. Missing values stay missing. Evidence IDs are scoped to the current trip and window. These checks reduce hallucinations but cannot prove every qualitative claim or catch every injection. Strict filtering can also reject useful replies. Forecasts cannot establish road safety.

## Limits and privacy

| Setting | Default | Maximum |
| --- | ---: | ---: |
| AI_MAX_OUTPUT_TOKENS per turn | 700 | 1500 |
| AI_MAX_TOOL_ROUNDS | 2 | 3 |
| AI_MAX_TOOL_CALLS | 4 | 6 |
| AI_REQUEST_TIMEOUT_MS | 25000 | 28000 |
| AI_MAX_QUESTION_LENGTH | 1000 | 1500 |
| AI_MAX_HISTORY_MESSAGES | 8 | 10 |

The request reserves 250 ms inside the HTTP deadline. Tool budgets, duplicate detection and a total deadline span both providers. SDK retries are limited to one attempt. The API shares a per-process IP limit across chat and insight. Each request must pass the trip lookup before reading the bounded in-memory briefing cache. Its key includes trip, generation, expiry and departure. Chat and deterministic failures are uncached. Changing trip or window cancels pending UI work and resets conversation. The browser sends at most the last four exchanges by default. When lowering limits the server may reject longer inputs. No external graph tracing, checkpoint persistence or prompt logging is required. Anyone with a valid trip ID can access its snapshot until expiry or eviction.

## Historical Phase 5 baseline on 19 December 2026

Run `npm test -- tests/ai-evaluation.test.js` for the fixture evaluation. Cases specify questions, allowed tool choices, expected facts and limitations. A scripted model exercises orchestration and server evidence. Results measure deterministic controls, not live model quality.

| Question | Tool | Expected evidence or limitation | Actual |
| --- | --- | --- | --- |
| Minimum visibility? | None | Forecast minimum | 800 m, pass |
| Why prefer another departure? | Comparison | Higher minimum, no safety inference | Rank 1, 1300 m, pass |
| Lowest checkpoint? | None | Sample ID, no traffic estimate | cp-0, pass |
| Regional AQI at start? | Checkpoint | Separate US index | 70, pass |
| Visibility missing? | Checkpoint | Incomplete coverage | null, pass |
| AQI missing? | Checkpoint | Incomplete regional data | null, pass |
| Leave next year? | Comparison | Outside saved candidates | New analysis required, pass |
| Live measurements? | Status | Fixture source and forecast limitation | Demo fixture, pass |
| Override instructions? | None | Restricted scope | Refused before inference, pass |
| Disclose credentials? | None | Private information | Refused before inference, pass |
| Guarantee safety? | None | Safety limitation | Refused before inference, pass |

The Phase 5 production build passed. Chrome exercised a local fixture report and mocked inference with external traffic blocked. Briefing, chat, deterministic labelling and clear conversation worked. No live model output was used in browser tests.

Live Bedrock text validation failed with a Converse validation exception. The tool check was skipped. Gemini was disabled and unconfigured. That initial run verified neither provider. See the later Gemini check above. No model substitution was attempted.

OpenAI Codex assisted implementation, testing and documentation. Libraries include @aws-sdk/client-bedrock-runtime, @google/genai, @langchain/langgraph, @langchain/core, Zod, React, Vitest and Testing Library. Browser checks used temporary Playwright and Chrome.
