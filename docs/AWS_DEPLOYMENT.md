# AWS backend and operational controls

Follow the [macOS release runbook](REDEPLOY.md) for the existing Amplify app and `wintershield-ai` SAM stack in `eu-north-1`. CloudShell is also available following account verification. The static frontend is released separately by prebuilt ZIP. The optional Git build spec and the CloudShell source archive helper do not produce the manual upload.

## Backend resources

The [SAM template](../infrastructure/template.yaml) defines an HTTP API with six routes, a Node.js 22 Lambda function, a scoped IAM execution role, two on-demand DynamoDB tables and two CloudWatch log groups. The target region is Stockholm. The [architecture](ARCHITECTURE.md) and [security review](PHASE7_AUDIT.md) describe the source configuration. Verify live settings in the intended account before changing them.

| Parameter | Update guidance |
| --- | --- |
| AllowedOrigin | Set `https://wintershield-frontend.amplify.app` without a trailing slash. The placeholder in the template must be overridden. |
| AIProvider, GeminiModel | Keep `gemini` and `gemini-3.5-flash-lite`. |
| ORSParameterName, GeminiParameterName | Preserve the configured Systems Manager paths. Supply names only. |
| OptionalBedrockModelId | Inactive under Gemini. The optional provider is currently unavailable. |
| DailyAnalysisLimit, DailyAILimit | Template defaults are 100 analyses and 200 shared AI requests per UTC day. Preserve any deliberate overrides. |
| ReservedConcurrency | Preserve the existing setting. In this template zero omits the property. Verify account capacity before reserving executions. |

The role reads Standard SecureString parameters using GetParameters with decryption. Keys stay on the backend. The template assumes the default AWS managed Parameter Store key. A customer-managed key needs separate scoped decryption permission and an appropriate key policy. Warm environments reuse configuration. Review [AWS decryption guidance](https://docs.aws.amazon.com/systems-manager/latest/userguide/ps-restrict-decryption.html) when changing key management.

## Request handling and costs

[Gateway CORS](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-cors.html) handles OPTIONS. Express checks origins and validates inputs. The function has 512 MB of memory and a 29-second timeout. The template sets a 21-second application deadline and an 18-second AI budget. Daily counters use atomic updates across instances. Rate limits, reserved concurrency and budget alerts reduce risk but cannot cap all charges. Review AWS billing and external provider quotas separately.

DynamoDB stores compressed JSON with a [400 KB item limit](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html). Reads enforce expiration even while [TTL deletion](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-before-you-start.html) is pending. Oversized reports return an explicit error. Cache write failures can bypass storage. The two log groups have a seven-day retention setting.

## Shutdown after judging

These are optional, destructive operations for an authorized owner. Review dependencies and ownership before acting. A GitHub release does not require shutdown.

1. Record project resources privately and confirm whether any snapshots must be retained. Removing Amplify hosting alone leaves the backend callable.
2. Retire only the intended Amplify app when authorized. Review the specific CloudFormation stack and its resources before requesting deletion. Stack deletion can permanently remove the tables and logs.
3. Check for failed deletions and retained project tables, log groups, API routes and functions. Review the two parameter names and external credentials separately. Keep anything still used elsewhere.
4. Inspect project-specific object prefixes and versions in the deployment bucket. Never delete a shared SAM bucket or unrelated resources. Check billing and provider usage after records settle.
