export function aiConfig(env = process.env) {
  function limit(key, fallback, max) {
    const n = Number(env[key]);
    return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : fallback;
  }
  return {
    enabled: (env.AI_PROVIDER || "bedrock") === "bedrock",
    region: env.AWS_REGION || "eu-north-1",
    model: env.BEDROCK_MODEL_ID || "amazon.nova-lite-v1:0",
    fallback: env.AI_FALLBACK_ENABLED === "true" && Boolean(env.GEMINI_API_KEY && env.GEMINI_MODEL),
    geminiModel: env.GEMINI_MODEL,
    tokens: limit("AI_MAX_OUTPUT_TOKENS", 700, 1500),
    rounds: limit("AI_MAX_TOOL_ROUNDS", 2, 3),
    calls: limit("AI_MAX_TOOL_CALLS", 4, 6),
    timeout: limit("AI_REQUEST_TIMEOUT_MS", 25000, 28000),
    question: limit("AI_MAX_QUESTION_LENGTH", 1000, 1500),
    history: limit("AI_MAX_HISTORY_MESSAGES", 8, 10),
  };
}
