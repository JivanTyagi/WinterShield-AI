import { bedrock } from "./bedrock.provider.js";
import { gemini } from "./gemini.provider.js";

export function providersFor(config, google) {
  if (config.primary === "gemini") return config.geminiReady ? [gemini(config, google)] : [];
  if (config.primary !== "bedrock") return [];
  return [bedrock(config), ...(config.fallback ? [gemini(config, google)] : [])];
}

// Only operational failures allow a new provider attempt. Never pass through SDK messages.
export function failure(error) {
  const status = error?.$metadata?.httpStatusCode ?? error?.status;
  if (error?.name === "ValidationException") {
    if (/inference profile/i.test(error.message)) return "direct model unavailable, inference profile required";
    if (/model identifier|model id/i.test(error.message)) return "invalid model identifier for region";
    if (/on.demand/i.test(error.message)) return "on-demand unavailable";
    if (/token/i.test(error.message)) return "token validation";
    if (/account|payment|subscription|agreement/i.test(error.message)) return "account validation";
    if (/region/i.test(error.message)) return "region validation";
    if (/authori|permission|not allowed/i.test(error.message)) return "access denied";
    if (/expired|invalid key/i.test(error.message)) return "credentials";
    return "Converse validation rejected";
  }
  if (error?.cause === "configuration" || status === 404) return "model/configuration";
  if (["CredentialsProviderError", "TokenProviderError", "ExpiredTokenException"].includes(error?.name)) return "credentials";
  if (status === 403 || status === 401 || error?.name === "AccessDeniedException") return "access denied";
  if (status === 429 || error?.name === "ThrottlingException") return "throttled";
  if (["AbortError", "TimeoutError"].includes(error?.name)) return "timeout";
  if (status >= 500 || ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN"].includes(error?.code)) return "unavailable";
  return "unverified";
}
