# Redeploy from macOS

This is the manual update path for the **existing** Stockholm backend and [Netlify site](https://wintershield-ai.netlify.app/). Use Terminal with zsh, AWS CLI v2 and AWS SAM CLI. CloudShell is unavailable. A documentation-only GitHub release requires no infrastructure changes. A connected Netlify project may rebuild on push, so check its production branch and deploy settings first.

## 1. Check local tools and identity

From the repository root, verify the tools. The release workstation has AWS CLI 2.44.5 and SAM CLI 1.175.0. Use a compatible Node 22 installation with npm 10 and make.

```zsh
node --version
npm --version
aws --version
sam --version
make --version
export AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 AWS_PAGER=""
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
read 'STACK?Existing CloudFormation stack name: '
export STACK
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text
```

Stop on any error. Confirm the existing stack is stable. Do not start a new stack to get around an access error.

## 2. Verify the existing origin and settings

```zsh
stack_output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
API_BASE_URL=$(stack_output ApiBaseUrl)
SITE=https://wintershield-ai.netlify.app
ALLOWED_ORIGIN=$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Parameters[?ParameterKey=='AllowedOrigin'].ParameterValue" --output text)
[[ "$ALLOWED_ORIGIN" == "$SITE" ]] && echo "Origin matches" || echo "STOP and review AllowedOrigin"
```

Inspect the public API origin privately. It must match the existing API Gateway HTTPS output without a trailing slash or /api suffix. Keep the exact Netlify origin above. If the check fails, reconcile it before releasing. Review the current stack parameters against your local SAM configuration. Never put secret values in template parameters or SAM configuration. See [AWS controls](AWS_DEPLOYMENT.md) for the parameter list.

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

Keep the existing stack, artifact location, region, model, SecureString **names**, limits and concurrency settings. Choose gemini and the exact Netlify origin. Leave rollback enabled. Review public route exposure and the IAM role before accepting the capability prompt. Reject unexpected stack creation, resource replacements, new permissions or table deletion. Save only reviewed non-secret settings locally. After confirmation, wait for successful completion.

```zsh
API_BASE_URL=$(stack_output ApiBaseUrl)
curl -fsS "$API_BASE_URL/api/health"
curl -i -X OPTIONS "$API_BASE_URL/api/trips/analyze" \
  -H "Origin: $SITE" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect a healthy JSON response and a successful preflight allowing the exact production site, POST and Content-Type.

## 5. Publish the static site only when needed

Build from the same terminal after confirming the production API origin. This block refuses missing or malformed origins.

```zsh
node -e 'const u=new URL(process.argv[1]); if(u.protocol!=="https:" || u.origin!==process.argv[1]) process.exit(1)' "$API_BASE_URL" &&
  VITE_API_BASE_URL="$API_BASE_URL" npm run build &&
  grep -Fl "$API_BASE_URL" frontend/dist/assets/*.js &&
  open frontend/dist
```

For a [manual Netlify deploy](https://docs.netlify.com/deploy/create-deploys/), open the existing site's Deploys page. Confirm the site name and record the previous successful deploy. Drag the **frontend/dist directory** containing index.html and assets to the existing site's deployment area. Never upload the repository, the backend or an old ZIP.

For an existing Git-connected project, retain its deployment controls instead. Use the repository root, build command npm run build, publish directory frontend/dist and public VITE_API_BASE_URL. Check its production branch before pushing. No provider keys belong in Netlify.

## 6. Verify or recover

Open the public site on desktop and mobile. Check the network origin, city search, report, checkpoint selection, departure switching and assistant source labels. Only if live verification is approved, run

```zsh
npm run validate:deployment -- "$API_BASE_URL" "$SITE"
aws logs tail "/aws/lambda/$(stack_output BackendFunctionName)" --since 10m --format short
```

The smoke test uses a real route, forecast requests and up to two AI requests. Keep logs private. If a frontend regression appears, republish the prior successful Netlify deploy. For backend failures inspect CloudFormation events, allow rollback to finish and rebuild the last verified revision if needed. Never delete the stack to revert code.
