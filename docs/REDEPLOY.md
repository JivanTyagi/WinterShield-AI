# Release the existing Amplify frontend and SAM backend

Use macOS Terminal with zsh from the repository root. AWS CloudShell is available after account verification for authorized AWS CLI work. The prompts below use zsh syntax, and the ZIP upload uses a local file. A documentation change needs no deployment.

- **Frontend only** — use sections 1, 5 and 6. Run the read-only checks in section 6 before uploading and again afterwards.
- **Backend or CORS change** — use sections 1–4 and 6. A frontend ZIP upload cannot change backend CORS. Skip deployment if the existing settings already match and no code changed.

## 1. Set public release values

```zsh
export AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 AWS_PAGER=""
STACK=wintershield-ai
SITE=https://wintershield-frontend.amplify.app
API_BASE_URL=https://7mh6eee05j.execute-api.eu-north-1.amazonaws.com
node --version
npm --version
```

Use Node 22 and npm 10. Both URLs are origins, without a trailing slash or `/api`. Run `npm ci` on a fresh checkout. Keep provider keys out of the shell commands, ZIP and frontend settings.

## 2. Inspect the existing backend before a change

Use AWS CLI v2, SAM CLI and make for backend work.

```zsh
aws --version
sam --version
make --version
```

Use the existing authorized **non-root** AWS CLI session. If using a named profile, select it in this shell. For an IAM Identity Center profile that needs renewal, run the login command as well.

```zsh
read 'AWS_PROFILE?Existing CLI profile name: '
export AWS_PROFILE
aws sso login --profile "$AWS_PROFILE"
```

Skip that block if your current session already supplies the intended role. Verify identity privately against the intended account and role. Stop if the identity is root, unexpected or unauthorized. Keep the output private. Never create permanent access keys for deployment.

```zsh
aws sts get-caller-identity --query Arn --output text
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text
```

Stop on any error. Confirm the existing stack is stable. Do not start a new stack to get around an access error.

### Verify the existing origin and settings

```zsh
stack_output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
[[ "$(stack_output ApiBaseUrl)" == "$API_BASE_URL" ]] && echo "API matches" || echo "STOP and review API"
ALLOWED_ORIGIN=$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Parameters[?ParameterKey=='AllowedOrigin'].ParameterValue" --output text)
[[ "$ALLOWED_ORIGIN" == "$SITE" ]] && echo "Origin matches" || echo "STOP and review AllowedOrigin"
```

Stop on a mismatched API. If `AllowedOrigin` differs, plan a reviewed SAM update before sending browser traffic to Amplify. Use the exact value of `SITE` in both the saved SAM parameter overrides and the change set. This one parameter configures API Gateway CORS and Lambda's `FRONTEND_ORIGINS`. Never use a wildcard or combine domains. Compare the remaining settings with [AWS controls](AWS_DEPLOYMENT.md). Keep secret values out of SAM configuration.

## 3. Build and verify locally

```zsh
npm ci
npm test
npm run sam:stage
sam validate --lint --template-file infrastructure/template.yaml
npm run sam:build
npm run sam:verify
```

The stage task gathers backend source and workspace manifests. The Makefile installs locked Linux production dependencies, including hoisted dependencies. The verification script exercises an HTTP API v2 health event with mock AWS clients. Docker and source ZIP uploads are unnecessary. Stop if any command fails.

## 4. Review a backend update

Only run this step for an approved backend or infrastructure change. [SAM deploy](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html) can upload artifacts and create a change set even before final confirmation.

For an existing reviewed root samconfig.toml with the correct default deployment settings, run

```zsh
sam deploy --template-file .aws-sam/build/template.yaml \
  --config-file "$PWD/samconfig.toml" --config-env default \
  --stack-name "$STACK" --region "$AWS_REGION" --confirm-changeset
```

If the file is absent or its settings need correction, use the guided alternative **instead**.

```zsh
sam deploy --guided --template-file .aws-sam/build/template.yaml \
  --config-file "$PWD/samconfig.toml" --stack-name "$STACK" \
  --region "$AWS_REGION" --confirm-changeset
```

Keep the existing stack, artifact location, region, model, SecureString **names**, limits and concurrency settings. Confirm the guided values `AIProvider=gemini`, `GeminiModel=gemini-3.5-flash-lite` and `AllowedOrigin=https://wintershield-frontend.amplify.app`. Leave rollback enabled. Review public route exposure and the IAM role before accepting the capability prompt. Reject unexpected stack creation, resource replacements, new permissions or table deletion. Save only reviewed non-secret settings locally. After confirmation, wait for successful completion and repeat section 2 to confirm the effective origin.

## 5. Build and upload a prebuilt ZIP

Run from the repository root after section 1. Stop if any check fails. The script creates a fresh archive to prevent leftover assets from older releases.

```zsh
(
  set -eu
  : "${API_BASE_URL:?Set the API origin in section 1}"
  node -e 'const u=new URL(process.argv[1]); if(u.protocol!=="https:" || u.origin!==process.argv[1]) process.exit(1)' "$API_BASE_URL"
  VITE_API_BASE_URL="$API_BASE_URL" npm run build
  grep -Fq "$API_BASE_URL" frontend/dist/assets/*.js
  archive_dir=$(mktemp -d /private/tmp/wintershield.XXXXXXXX)
  archive="$archive_dir/wintershield-frontend.zip"
  (cd frontend/dist && zip -qr "$archive" . -x '*.DS_Store' '__MACOSX/*')
  unzip -tq "$archive"
  unzip -Z1 "$archive" | grep -Fx index.html
  echo "$archive"
)
```

1. Inspect the archive. It must contain `index.html` and `assets/` at the root. Exclude source files, backend configuration, credentials and enclosing `dist/` directories. Keep the previous known-good ZIP privately for rollback.
2. In AWS Amplify open the **existing app and production deployment target** serving [WinterShield AI](https://wintershield-frontend.amplify.app). Confirm the domain. Start a new manual deployment and upload the ZIP printed above. On macOS use Command+Shift+G in the file picker to enter its path.
3. Select the **prebuilt** upload option so Amplify serves the compiled files directly. Skip source install and build steps. Confirm the target, deploy only after review, wait for success and verify section 6. See [AWS manual deployment guidance](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html).

The [optional Git build spec](../amplify.yml) describes a separate [Git-connected monorepo build](https://docs.aws.amazon.com/amplify/latest/userguide/monorepo-configuration.html) with app root `frontend`, repository-root build and output `frontend/dist`. It would require a public `VITE_API_BASE_URL` at build time. Manual uploads bypass it. The CloudShell source ZIP and GitHub test workflow are separate from publishing.

## 6. Verify or recover

Run section 1 first. These read-only checks avoid routing and model calls.

```zsh
curl -fsS -o /dev/null -w 'Frontend HTTP %{http_code}\n' "$SITE/"
curl -fsSi "$API_BASE_URL/api/health" -H "Origin: $SITE"
curl -fsSi -X OPTIONS "$API_BASE_URL/api/trips/analyze" \
  -H "Origin: $SITE" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect frontend and health HTTP 200, WinterShield JSON with `status: ok`, and a successful preflight allowing the exact Amplify origin, POST and Content-Type. Check the allow-origin header on health too. An OPTIONS 204 alone is insufficient. Compare with the [recorded observations](API_VALIDATION.md#amplify-migration).

Hard-refresh the site on desktop and mobile. Verify that assets load and the browser requests health from the expected API Gateway origin. With approval for provider usage, check city search, one report, checkpoint selection, departure switching and Gemini evidence. Keep trip links private. For a separate live backend smoke test only when needed, run

```zsh
npm run validate:deployment -- "$API_BASE_URL" "$SITE"
```

The smoke test uses a real route, forecast requests and up to two AI requests. Keep logs private. For a frontend regression, redeploy the last verified Amplify ZIP. For backend failures inspect CloudFormation events, allow rollback to finish and rebuild the last verified revision if needed. Never delete the stack to revert code.

### Previous host and rollback

Netlify (`https://wintershield-ai.netlify.app`) is the previous host. If an authorized rollback requires it, first confirm a working static build on the existing Netlify site targets the same API. Set `SITE=https://wintershield-ai.netlify.app` and substitute that exact origin for Amplify in the reviewed SAM update and saved parameters. Repeat the checks using the rollback site. Only one origin can use the API from a browser at a time. Returning to Amplify requires restoring its origin through the same process.
