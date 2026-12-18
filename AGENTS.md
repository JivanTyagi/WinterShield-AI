# WinterShield AI development

- Work on one approved task at a time. Test it and wait for the user to push and confirm before continuing.
- Keep JavaScript simple. Use ES modules and one npm lockfile at the root.
- Keep React and Vite in frontend/. Keep Express in backend/ and separate app creation from local server startup.
- Put automated tests in tests/. Run npm test and npm run build from the root. Mock external providers and keep the Vitest fetch guard enabled.
- Run npm run validate:apis only when a live check is needed. Reuse verified results for unchanged providers and label them with the original date.
- Keep secrets on the backend. Never log credentials or authorization headers. Use the standard AWS credential provider chain.
- Use real provider data. Preserve missing values and distinguish forecasts from observations. Never guarantee road safety.
- Keep calculations deterministic. The future AI assistant may explain computed results and use authorized tools. Core features must work without AI.
- Document sources, libraries and AI development tools. Report only verified results.
- See [Architecture](docs/ARCHITECTURE.md) for workspace commands and [API validation](docs/API_VALIDATION.md) for provider checks, limits and credits.
