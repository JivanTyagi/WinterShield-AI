# Public security review

## Amplify migration follow-up · 20 December 2026

[Public HTTP checks](API_VALIDATION.md#amplify-migration) confirmed the Amplify assets, API health and single-origin browser policy for the tested requests. No live IAM or stack inspection was performed. The Phase 7 references to Netlify below describe the previous deployment.

## Historical Phase 7 review

**Scope** • Local release candidate, Git objects and index, generated assets, saved API collection, application code and infrastructure template. This review covers source and local build behaviour. Live IAM grants, Netlify settings, AWS configuration and provider accounts were outside scope.

## Release hygiene

- The review used filename and pattern checks for credentials, local paths, account metadata, identifiers, saved requests and authentication material. Local secret stores stay outside the release. The Postman collection uses public sample cities, empty runtime variables and a generated ID for the unknown-trip test.
- Only the public API origin belongs in frontend configuration. Keep provider credentials in backend-only local configuration or encrypted Parameter Store entries. Production uses the Lambda execution role.
- Keep Git history intact. Review author metadata separately before opening repository access. Pattern checks are heuristic and cannot prove absence of every sensitive value. Inspect the final staged changes, including screenshots, after any edits.

## Controls and limits

| Area | Implementation and residual risk |
| --- | --- |
| AWS permissions | The SAM role scopes logging, DynamoDB and parameter reads to project resources. Counter updates are restricted by key prefix. Bedrock permission is conditional. Check the effective policies and any additional grants in the deployed account. |
| Snapshot access | The backend rejects expired records on read, independently of DynamoDB cleanup. Expiry does not imply immediate physical deletion. Anyone with a valid trip identifier can retrieve the temporary report. Keep trip links private. |
| Browser access | API Gateway handles preflight. Express also checks the configured origin. Verify the exact Netlify origin after deployment. CORS cannot authenticate direct HTTP clients. |
| Usage controls | Gateway throttling, request validation, per-process IP limits and conditional shared daily counters reduce abuse. Failed attempts can count. Quotas and billing alerts are not spending caps. |
| Assistant | Tools are read-only and limited to one saved report. The server checks arguments, evidence, call budgets and deadlines. The model receives relevant journey context. Avoid sensitive personal details in messages. Generated explanations may still be wrong. |
| Observability | The application records route patterns, operational counters and sanitized error codes. The template sets seven-day log retention. Keep request bodies, raw URLs, credentials and conversations out of logs and public recordings. |

## Before release

1. Run the [offline checks](../README.md#verification) and inspect the staged file list and diff privately. Keep only the sanitized public review.
2. Verify the production origin, IAM policies, retention settings and quotas with an authorized role when performing the [manual release](REDEPLOY.md).
3. Review the platform's secret scanning and push protection settings. If a suspicious value is found, stop publication and have the owner investigate it privately.

For private reporting, use the repository's private vulnerability reporting channel if enabled. Never post credentials, private trip URLs or raw logs in public issues.
