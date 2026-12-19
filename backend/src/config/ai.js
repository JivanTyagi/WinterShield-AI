export function aiConfig(env = process.env) {
  function limit(key, fallback, max) {
    const n = Number(env[key]);
    return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : fallback;
  }
  const primary = env.AI_PROVIDER?.trim().toLowerCase() || "bedrock";
  const geminiReady = Boolean(env.GEMINI_API_KEY?.trim() && env.GEMINI_MODEL?.trim());
  return {
    primary, geminiReady,
    region: env.AWS_REGION || "eu-north-1",
    model: env.BEDROCK_MODEL_ID || "amazon.nova-lite-v1:0",
    fallback: primary === "bedrock" && env.AI_FALLBACK_ENABLED === "true" && geminiReady,
    geminiModel: env.GEMINI_MODEL?.trim(),
    tokens: limit("AI_MAX_OUTPUT_TOKENS", 700, 1500),
    rounds: limit("AI_MAX_TOOL_ROUNDS", 2, 3),
    calls: limit("AI_MAX_TOOL_CALLS", 4, 6),
    timeout: limit("AI_REQUEST_TIMEOUT_MS", 25000, 28000),
    question: limit("AI_MAX_QUESTION_LENGTH", 1000, 1500),
    history: limit("AI_MAX_HISTORY_MESSAGES", 8, 10),
  };
}
