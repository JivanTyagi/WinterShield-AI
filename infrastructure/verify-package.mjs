import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const root = resolve(".aws-sam/build/Backend");
let bytes = 0;
for (const path of readdirSync(root, { recursive: true })) {
  assert(!/(^|\/)(\.env.*|\.git|credentials|[^/]+\.(pem|key|node))$/.test(path), "Unexpected sensitive or native file");
  assert(!/^(frontend|tests|backend\/scripts|node_modules\/(vite|vitest|react))\//.test(path), "Unexpected development files");
  const file = statSync(resolve(root, path));
  if (file.isFile()) bytes += file.size;
}
assert(bytes < 250 * 1024 * 1024);
const { createHandler } = await import(pathToFileURL(resolve(root, "backend/src/lambda.js")));
const env = {
  STORAGE_PROVIDER: "dynamodb", TRIP_TABLE_NAME: "trips", CACHE_TABLE_NAME: "cache",
  AI_PROVIDER: "gemini", GEMINI_MODEL: "fixture", ORS_PARAMETER_NAME: "/ors", GEMINI_PARAMETER_NAME: "/ai",
};
const ssm = { send: async () => ({ Parameters: ["/ors", "/ai"].map(Name => ({ Name, Type: "SecureString", Value: "fixture" })) }) };
const proxy = createHandler({ env, ssm, dynamo: {}, logger: () => {} });
const result = await proxy({
  version: "2.0", rawPath: "/api/health", rawQueryString: "", headers: {},
  requestContext: { http: { method: "GET", sourceIp: "192.0.2.1" } },
}, { awsRequestId: "offline" });
assert.equal(result.statusCode, 200);
assert.equal(JSON.parse(result.body).status, "ok");
console.log("PASS | packaged v2 health using mock AWS clients |", Math.ceil(bytes / 1048576), "MiB");
