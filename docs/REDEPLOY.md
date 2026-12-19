# Update the existing AWS and Netlify deployment

Phase 7 is a local candidate for the existing site. These steps are manual. Use an authorized non-root role in CloudShell. Do not create a second stack, copy credentials into deployment parameters, or deploy a source ZIP to Netlify.

## 1. Prepare source locally

In the project root with Node 22.16 or compatible Node 22, npm 10 and Python 3, run

```sh
npm ci
npm test
npm run build
python3 infrastructure/source-zip.py
unzip -l wintershield-source.zip
```

Review the file list. The archive contains source, tests, infrastructure and manifests. Local dotenv files, SAM configuration, AWS credentials and node_modules must stay out. Record the existing Netlify production URL and the current successful deploy in Netlify. Verify the existing AWS stack name in CloudFormation in Stockholm. Confirm the intended change with the owner before proceeding.

## 2. Build in AWS CloudShell

Use Actions → Upload file to upload wintershield-source.zip. Run the commands in a fresh shell. Enter the actual existing stack name when asked. The template uses a default stage and exact HTTPS origin with no path or trailing slash.

```sh
export AWS_DEFAULT_REGION=eu-north-1 AWS_REGION=eu-north-1
read -r -p "Existing CloudFormation stack name: " STACK
export STACK
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text
export API_BASE_URL=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text)
export ALLOWED_ORIGIN=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='AllowedOrigin'].ParameterValue" --output text)
printf 'API %s\nSite %s\n' "$API_BASE_URL" "$ALLOWED_ORIGIN"
export WORK=$(mktemp -d /tmp/wintershield.XXXXXX)
cd "$WORK"
unzip -q "$HOME/wintershield-source.zip"
node --version
sam --version
npm ci --no-fund --no-audit
npm test
npm run sam:stage
sam validate --lint --template-file infrastructure/template.yaml
npm run sam:build
npm run sam:verify
```

Stop if the stack is missing, unstable or unexpected, if a command fails, if the API output is missing, or if AllowedOrigin differs from the public Netlify origin. Verify any intentional origin change separately. The Lambda build stages the nested backend with the workspace lockfile. Its smoke test uses a synthetic HTTP API v2 health request.

## 3. Review and update AWS

In CloudFormation → current stack → Parameters, check the existing model ID, SSM **names**, daily limits and reserved concurrency. Do not reveal parameter values from Parameter Store. Reuse the current non-secret CloudFormation settings exactly. Gemini stays primary. The template keeps Bedrock disabled in this mode.

```sh
sam deploy --guided --template-file .aws-sam/build/template.yaml \
  --stack-name "$STACK" --region "$AWS_REGION" \
  --config-file "$WORK/samconfig.toml" --confirm-changeset
```

Review the [SAM deploy prompts](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html). Confirm the same account, region and stack. Preserve AllowedOrigin, GeminiModel, AIProvider, ORSParameterName, GeminiParameterName, OptionalBedrockModelId, ReservedConcurrency, DailyAnalysisLimit and DailyAILimit. Keep rollback enabled and approve IAM changes only after reviewing the scoped policy. Acknowledge the public endpoints only if that exposure is intended. Cancel if SAM proposes a new stack, table replacement, expanded permissions or other unexpected changes. After a successful update, recheck the stack outputs.

```sh
export API_BASE_URL=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text)
curl -fsS "$API_BASE_URL/api/health"
curl -i -X OPTIONS "$API_BASE_URL/api/trips/analyze" \
  -H "Origin: $ALLOWED_ORIGIN" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect a healthy response and the exact allowed site origin on preflight. Deploy the backend first because the updated UI reads new briefing fields.

## 4. Build and publish to the existing Netlify site

In the same CloudShell session, verify the API origin is the actual public API Gateway URL. The build embeds only this public value. The client appends /api.

```sh
VITE_API_BASE_URL="$API_BASE_URL" npm run build
grep -Fl "$API_BASE_URL" frontend/dist/assets/*.js
(cd frontend/dist && zip -qr "$WORK/wintershield-site.zip" .)
unzip -l wintershield-site.zip
echo "$WORK/wintershield-site.zip"
```

Download the site ZIP using CloudShell Actions → Download file and the printed absolute path. On the Mac, extract it into a fresh directory.

```sh
SITE_DIR=$(mktemp -d)
unzip -q "$HOME/Downloads/wintershield-site.zip" -d "$SITE_DIR"
test -f "$SITE_DIR/index.html" && open "$SITE_DIR"
```

Open the existing project in Netlify → Deploys. For a [manual Netlify deploy](https://docs.netlify.com/deploy/create-deploys/), drag the extracted directory containing index.html and assets into that project's manual deploy area. Verify the project name before dropping it. If the existing project uses a Git build instead, keep its release controls. Use repository root as base, npm run build as build command, frontend/dist as publish directory and VITE_API_BASE_URL as the only required public variable. Git push may trigger a connected deploy.

## 5. Verify and recover

Check the production URL on mobile and desktop. Verify a real report, selected window, briefing source and regional AQI. Ask the Panipat and Delhi questions from the [demo](DEMO_SCRIPT.md). Confirm no requests use localhost and no old recommendation appears after a time passes.

Only if a live smoke run is needed, the following uses one new route, forecast requests and up to two AI endpoint requests. It consumes provider and daily quotas.

```sh
npm run validate:deployment -- "$API_BASE_URL" "$ALLOWED_ORIGIN"
aws logs tail "/aws/lambda/$STACK-backend" --since 10m --format short
```

For a frontend regression, republish the previously recorded successful Netlify deploy. For a backend regression, review CloudFormation events, allow rollback to finish and rebuild the previous known-good revision against the same stack settings if needed. Never delete the stack to roll back code. For shutdown, remove the correct Netlify project instead of Amplify, then follow the AWS resource review in the [original AWS guide](AWS_DEPLOYMENT.md#shutdown-after-judging).
