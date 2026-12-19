# Original Phase 6 AWS and optional Amplify setup

**Existing deployment uses Netlify.** Follow [Update the existing AWS and Netlify deployment](REDEPLOY.md) for Phase 7. The Amplify steps below are a historical alternative. Do not apply the placeholder origin to the existing stack.

Phase 6 prepares a public demo in **Europe (Stockholm), eu-north-1**. The commands below are for the project owner. Only the deploy and console steps create cloud resources. Local preparation does not verify your account, credits, permissions or live services.

## 1. Check the account before spending

- Sign in with an authorized console session. In Billing and Cost Management review Credits, Bills, the account plan and relevant service limits. Confirm which charges the credits cover. Set a low budget alert. An alert is not a hard spending cap. Review Gemini and OpenRouteService quotas separately.
- Choose Stockholm. Check that CloudShell, CloudFormation, the SAM artifact bucket, Lambda, HTTP APIs, DynamoDB, CloudWatch Logs, Parameter Store and Amplify are available. Deployment requires permission to create the listed resources and create/pass the scoped function role. Ask the account owner about denials. Keep public access blocks, IAM controls and rollback enabled.
- The known Bedrock blocker is the account's reported **ValidationException — Operation not allowed** in both Playground and the app. This stack defaults to Gemini only. No Bedrock capacity or model invocation permission is provisioned in that mode. Other AWS services have not been verified in your account.
- Rotate any credential that has appeared in a chat, screenshot or terminal log. Revoke the exposed value. Store replacements only in the backend or Parameter Store. Never paste them into CloudShell commands, CloudFormation parameters, Git, Amplify settings or this chat.

## 2. Store credentials in Stockholm

In Systems Manager → Parameter Store choose **Create parameter** twice. Use the exact names below, **Standard** tier, **SecureString**, the default AWS managed key **alias/aws/ssm**, and the respective private API value. Leave the values out of descriptions and tags. Check for existing parameters before creating or changing anything.

| Name | Value |
| --- | --- |
| `/wintershield-ai/ors-api-key` | OpenRouteService key |
| `/wintershield-ai/gemini-api-key` | Fresh Google Gemini API key |

The role can call GetParameters only for the selected names. [AWS managed SSM key decryption](https://docs.aws.amazon.com/systems-manager/latest/userguide/ps-restrict-decryption.html) needs no additional broad KMS grant. A customer-managed key would need its key policy and a separate kms:Decrypt permission scoped to that key, the regional SSM service and the parameter encryption contexts.

Successful cold starts cache clients and secrets. After rotating a key, update the Lambda configuration through the stack to recycle execution environments. A missing ORS value or failed SSM request produces a sanitized 503 with a ten-second retry interval. Missing Gemini configuration permits report summaries and is checked again after a minute.

## 3. Prepare the upload on your Mac

From the repository root, run

```sh
python3 infrastructure/source-zip.py
unzip -l wintershield-source.zip
```

The archive contains source, package manifests, tests and infrastructure. Review the list before uploading. It leaves out local environment files, credentials, Git metadata, build folders and node_modules. Never upload the entire working directory. Use the **source ZIP** only for CloudShell. The website gets a different ZIP in step 8.

## 4. Open CloudShell and build

Open the AWS console CloudShell terminal in Stockholm. Use **Actions → Upload file** to upload `wintershield-source.zip`. The session supplies temporary credentials. Do not run aws configure or create access keys. In a new terminal run

```sh
export AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1
export STACK=wintershield-ai
aws sts get-caller-identity --query Account --output text
node --version
npm --version
sam --version
make --version
df -h /tmp
```

Verify the account privately. Use Node 22.16 or a newer 22.x release with npm 10. If needed and nvm is installed, use `nvm install 22` and `nvm use 22`. Use a current SAM CLI. Work in temporary space to conserve home storage. Keep this shell open and save configuration privately before it expires.

```sh
export WORK=$(mktemp -d /tmp/wintershield.XXXXXX)
cd "$WORK"
unzip -q "$HOME/wintershield-source.zip"
export npm_config_cache="$WORK/npm-cache"
npm ci --no-fund --no-audit
npm test
npm run sam:stage
sam validate --lint --template-file infrastructure/template.yaml
npm run sam:build
npm run sam:verify
```

Stop on errors. The [SAM build](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-build.html) stages an allowlist of files into .sam-source. Make installs Linux x64 production dependencies from the shared lockfile without scripts or optional native packages. It copies backend and hoisted dependencies while excluding browser peers. The verification script checks the package and calls the packaged handler using mock AWS clients. Docker is unnecessary.

## 5. Review and deploy the backend manually

**This step can incur charges.** Review the source template and the account before proceeding. To check capacity, run `aws lambda get-account-settings --query AccountLimit.UnreservedConcurrentExecutions`. If permission is unavailable or the value is below 103, leave ReservedConcurrency at 0. In this template 0 omits the setting. It does not disable the function. AWS requires [at least 100 unreserved executions](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html).

From the extracted project root use the built template explicitly.

```sh
sam deploy --guided --template-file .aws-sam/build/template.yaml --region "$AWS_REGION" --config-file "$WORK/samconfig.toml"
```

Answer [SAM guided deployment](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html) prompts as follows. Wording and order vary by version.

| Prompt | Answer |
| --- | --- |
| Stack Name, AWS Region | wintershield-ai, eu-north-1. Verify an existing stack is yours before updating it. |
| AllowedOrigin | Initially accept https://pending.invalid. This deliberately excludes real browsers until the site URL is known. |
| GeminiModel | Enter the exact model ID verified for your Google account. The previous local check used gemini-3.5-flash-lite. Never enter the key. |
| AIProvider | gemini |
| ORSParameterName, GeminiParameterName | Accept the two parameter paths from step 2. |
| OptionalBedrockModelId | amazon.nova-lite-v1:0, inactive under Gemini. |
| ReservedConcurrency | 3 if the account can reserve it, otherwise 0. |
| DailyAnalysisLimit, DailyAILimit | 100 and 200 positive integers, or lower values for testing. |
| Confirm changes before deploy | Y. Inspect the change set every time. |
| Allow SAM CLI IAM role creation | Y for the reviewed scoped role. If asked for capabilities use CAPABILITY_IAM. |
| Disable rollback | N. Leave rollback protection enabled. |
| Endpoint may not have authorization | Each of the six routes is intentionally public. Acknowledge only if accepting that exposure for this demo. Otherwise cancel and add authentication before deployment. |
| Deployment bucket | Allow SAM to manage an encrypted deployment bucket, or use an approved private bucket. Do not make it public. |
| Save arguments, configuration file and environment | Y, the specified samconfig.toml and default environment. Keep the file private and out of Git. |
| Deploy this changeset | Review changes to the role, six routes, function, log groups and two tables. Confirm only if expected. No provisioned capacity is needed. |

If deployment fails, open CloudFormation → wintershield-ai → Events. Record the first failed resource, error code and sanitized reason. A restricted account may need an administrator to allow iam:PassRole, artifact upload, log delivery or resource creation. Avoid retrying a failed stack blindly or attaching administrator permissions.

## 6. Verify outputs and health

```sh
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs' --output table
export API_BASE_URL=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text)
curl -fsS "$API_BASE_URL/api/health"
```

Expect status ok, WinterShield AI and a timestamp. Health confirms initialization only. The outputs also include BackendFunctionName, TripTableName, CacheTableName and Region. The HTTP API uses the default stage with no extra stage path.

## 7. Build the production website

```sh
VITE_API_BASE_URL="$API_BASE_URL" npm run build
grep -Fl "$API_BASE_URL" frontend/dist/assets/*.js
(cd frontend/dist && zip -qr "$WORK/wintershield-site.zip" .)
unzip -l wintershield-site.zip
echo "$WORK/wintershield-site.zip"
```

Check that grep lists a compiled file and index.html is at the ZIP root. Only the HTTPS origin belongs in VITE_API_BASE_URL. The client appends /api. No frontend key is required. A local `npm run dev` continues to use the Vite proxy. Rebuild and re-upload if the API origin changes.

## 8. Upload the site and finish CORS

1. CloudShell → Actions → Download file. Supply the absolute website ZIP path printed above.
2. Open Amplify Hosting → Create new app → **Deploy without Git**. Choose an app name such as wintershield-ai and branch such as demo. Upload only `wintershield-site.zip` and select deploy. See [Amplify manual deployments](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html).
3. Copy the assigned public HTTPS origin without a path or trailing slash. The API will initially reject this browser origin.
4. In the **same shell and directory**, run the same guided command. Keep the same stack, region, model and limits. Replace **AllowedOrigin** with the exact Amplify origin. Save the updated configuration and review the change set. Stop if it proposes deleting tables or replacing unrelated resources.

```sh
sam deploy --guided --template-file .aws-sam/build/template.yaml --region "$AWS_REGION" --config-file "$WORK/samconfig.toml"
```

[API Gateway HTTP API CORS](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-cors.html) handles OPTIONS and response headers. Express also checks the origin but emits CORS headers only locally. CORS is not authentication. Direct clients may omit Origin. The optional amplify.yml is for a Git-connected app with monorepo root frontend and public VITE_API_BASE_URL. That path is separate from the manual ZIP workflow.

## 9. Run one live validation

Replace the example origin with the deployed site. The script accepts positional arguments or API_BASE_URL and ALLOWED_ORIGIN. Do not run against an unrelated URL.

```sh
export ALLOWED_ORIGIN=https://demo.REPLACE.amplifyapp.com
npm run validate:deployment -- "$API_BASE_URL" "$ALLOWED_ORIGIN"
```

This checks preflight, health, two real location lookups, one future road analysis, an unchanged saved snapshot, invalid input and at most one briefing and one chat request. It reports HTTP status, elapsed time, coverage and provider. A deterministic fallback fails live AI validation. The read-back checks equality and expiry. It cannot prove a different Lambda instance handled the read. Check the saved record privately in DynamoDB if needed. Do not publish trip URLs or IDs.

Open the Amplify URL, check Online, autocomplete, the route, charts, window switching and both AI controls. Real journeys and AI requests consume quota. For a 403 check the exact origin in both Gateway and Lambda. For a 503 check the sanitized error code, SecureString names, region and permissions. A 429 may come from Gateway, the process limiter or the daily UTC counter.

## Operations and cost control

- Two on-demand DynamoDB tables hold gzip-compressed JSON with numeric expiresAt. The [400 KB limit](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html) includes metadata. Oversized trips fail explicitly. Oversized cache entries bypass caching. Reads reject expired items before [TTL deletion](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-before-you-start.html). Snapshot reads are strongly consistent. Route reuse is off.
- Atomic UpdateItem conditions on quota-prefixed cache keys enforce separate UTC daily analysis and shared insight/chat limits across instances. A validated attempt can count even if a provider fails. A warm briefing cache hit skips inference and the daily charge. Quota storage outages fail closed. Process-local IP counters use Gateway sourceIp. HTTP throttles and counters reduce abuse but cannot guarantee a fixed bill. There are no authenticated user accounts. Anyone holding a temporary trip ID can access its snapshot and request AI until expiry or deletion.
- Lambda runs Node 22, 512 MB, 29 seconds. HTTP work has a 21-second deadline and the assistant has 18 seconds, 700 output tokens per turn, two tool rounds and four calls by default. Only explicit actions invoke inference. No VPC, NAT, provisioned throughput, paid dashboards or scheduled jobs are needed.
- Gemini sends selected context to Google. For a future approved Bedrock switch, choose bedrock and a direct authorized model ID. IAM then grants only bedrock:InvokeModel for that regional foundation model via Converse. No deployed bearer token or static access key is used.
- Logs expire after seven days. Inspect status, latency, cache outcomes, checkpoint coverage, tool counts and sanitized codes. Use the CloudWatch console for the Gateway log group listed under CloudFormation Resources. Keep logs and API responses private.

```sh
aws logs tail "/aws/lambda/$STACK-backend" --since 15m --format short
aws cloudformation list-stack-resources --stack-name "$STACK" --output table
```

## Shutdown after judging

Review identifiers and ownership before each manual action. Record the table, log group and artifact names first. Deletion can permanently remove snapshots.

1. In Amplify delete only the demo app and its branches. This alone leaves the public API available.
2. In CloudFormation select the specific wintershield-ai stack, review resources, then choose Delete when ready. Wait for completion and inspect failed deletions. The template does not request retained tables.
3. Review DynamoDB for leftover project tables, CloudWatch for leftover log groups and Lambda/API Gateway for project resources. Remove only confirmed leftovers.
4. In Parameter Store review the two project parameters and delete them only if unused by other apps. Revoke unused external credentials separately.
5. Review SAM-managed S3 artifact prefixes and versions. Never delete a shared SAM bucket, shared deployment stack or unrelated objects. Remove obsolete project artifacts only after checking references.
6. Review Billing, budgets, provider usage and credits again after usage records settle. Remove local ZIPs and temporary files when no longer needed.

Development used OpenAI Codex, [CodeGenie serverless-express](https://github.com/CodeGenieApp/serverless-express), AWS SDK for JavaScript v3, SAM CLI, cfn-lint, npm workspaces and Vitest.
