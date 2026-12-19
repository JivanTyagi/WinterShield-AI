# WinterShield AI development

- Work on one approved task at a time. Test it and wait for the user to push and confirm before continuing.
- Keep JavaScript simple. Use ES modules and one npm lockfile at the root.
- Keep React and Vite in frontend/. Keep Express in backend/ and separate app creation from local server startup.
- Put automated tests in tests/. Run npm test and npm run build from the root. Mock external providers and keep the Vitest fetch guard enabled.
- Run npm run validate:apis only when a live check is needed. Reuse verified results for unchanged providers and label them with the original date.
- For Phase 3 use npm run validate:backend against a running server only when an end-to-end provider check is needed. Avoid repeating the other live checks or Postman run for the same change.
- Keep route parameters, query values, trip IDs, bodies and coordinates out of logs. Use route patterns and request IDs. Treat saved trip URLs as private.
- Preserve the original forecast retrieval time on cache hits and never refresh a snapshot during retrieval. Keep routing reuse disabled unless permission is confirmed.
- Keep secrets on the backend. Never log credentials or authorization headers. Use the standard AWS credential provider chain.
- Use real provider data. Preserve missing values and distinguish forecasts from observations. Never guarantee road safety.
- Keep calculations deterministic. The AI assistant may explain computed results and use authorized tools. Core features must work without AI.
- Document sources, libraries and AI development tools. Report only verified results.
- See [Architecture](docs/ARCHITECTURE.md) for workspace commands and [API validation](docs/API_VALIDATION.md) for provider checks, limits and credits.
- See [Backend API](docs/BACKEND_API.md) for the REST contract, configuration, repository limitations and Postman workflow.
- Keep browser REST calls in frontend/src/services/api.js. Only public configuration belongs in VITE_ variables. Treat user input as IST and send UTC timestamps.
- Use the server's geometry, departure rankings and checkpoint data. Switching windows must update every view from the same report without another analysis. Preserve chart gaps and visible map credits.
- See [Frontend](docs/FRONTEND.md) for keyboard, browser and offline test checks. Use mocked data for regression tests and label fixture screenshots clearly.

- Follow [Agentic AI](docs/AGENTIC_AI.md). Bind tools to one retrieved snapshot and use its active window. Validate tool inputs and evidence. Share deadlines and budgets across providers.
- Keep local Bedrock bearer tokens in the backend only. Use standard on-demand inference, no provisioned resources. Keep Gemini opt-in. Never trace prompts, provider responses or chat.
- Mock AI SDK calls during tests. Run npm run validate:ai only for a needed live check. Preserve the report summary when inference fails.

- See [AWS deployment](docs/AWS_DEPLOYMENT.md). Keep memory storage local by default. Mock SSM and DynamoDB in tests. Preserve numeric TTL checks, conditional daily quotas and the restricted runtime role.
- Stage only source and manifests. Validate SAM and verify packaged HTTP API v2 handling before deployment. Never deploy, create parameters or delete cloud resources without approval.
