import serverlessExpress from "@codegenie/serverless-express";
import { SSMClient } from "@aws-sdk/client-ssm";
import { GoogleGenAI } from "@google/genai";
import { createApp } from "./app.js";
import { storageConfig } from "./config/storage.js";
import { aiConfig } from "./config/ai.js";
import { httpConfig } from "./config/http.js";
import { loadSecrets } from "./config/secrets.js";
import { getDrivingRoute } from "./services/routing.service.js";
import { providersFor } from "./providers/aiProviderFactory.js";

export function createHandler({ env = process.env, ssm, dynamo, logger = record => console.log(JSON.stringify(record)) } = {}) {
  let ready;
  let retryAt = 0;

  async function initialize() {
    const config = storageConfig(env);
    if (config.provider !== "dynamodb") throw Error("Lambda requires durable storage");
    ssm ??= new SSMClient({ maxAttempts: 1 });
    const { ors, geminiKey, useGemini } = await loadSecrets(ssm, env);
    const ai = aiConfig({ ...env, GEMINI_API_KEY: geminiKey });
    if (useGemini && !ai.geminiReady) {
      logger({ level: "warn", errorCode: "GEMINI_CONFIG_UNAVAILABLE" });
      retryAt = Date.now() + 60000;
    }
    const google = ai.geminiReady ? new GoogleGenAI({ apiKey: geminiKey, vertexai: false }) : undefined;
    const app = createApp({
      config, dynamo, logger, gatewayCors: true, http: httpConfig(env),
      routing: (from, to) => getDrivingRoute(from, to, ors),
      aiConfig: ai, aiProviders: providersFor(ai, google),
    });
    // Never allow the adapter's debug/error output to serialize a raw event.
    return serverlessExpress({ app, logSettings: { level: "none" }, respondWithErrors: false });
  }

  return async function handler(event, context) {
    if (retryAt && Date.now() >= retryAt) {
      ready = undefined;
      retryAt = 0;
    }
    let proxy;
    try {
      ready ??= initialize();
      proxy = await ready;
      return await proxy(event, context);
    } catch {
      if (!proxy && !retryAt) retryAt = Date.now() + 10000;
      const code = proxy ? "ADAPTER_ERROR" : "INITIALIZATION_FAILED";
      const requestId = context.awsRequestId;
      logger({ level: "error", errorCode: code, requestId, responseStatus: 503 });
      return {
        statusCode: 503, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": "10" },
        body: JSON.stringify({ success: false, error: { code, requestId, message: "Backend temporarily unavailable. Retry shortly." } }),
      };
    }
  };
}

export const handler = createHandler();
