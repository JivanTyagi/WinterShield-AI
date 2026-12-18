const temporaryStatuses = [408, 500, 502, 503, 504];
const networkCodes = ["ECONNRESET", "EAI_AGAIN", "ETIMEDOUT", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT"];

export class ProviderError extends Error {
  constructor(message, retryable = false, code = "PROVIDER_ERROR") {
    super(message);
    this.retryable = retryable;
    this.code = code;
  }
}

async function requestJson(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: "error",
    });

    if (!response.ok) {
      await response.body?.cancel();
      // Leave rate limits and provider-specified waiting periods to the caller.
      const retryable = temporaryStatuses.includes(response.status)
        && !response.headers.has("retry-after");
      throw new ProviderError(`Provider returned HTTP ${response.status}`, retryable);
    }

    // Keep the timeout active while reading the response body.
    return await response.json();
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (controller.signal.aborted) {
      throw new ProviderError("Provider request timed out", true, "PROVIDER_TIMEOUT");
    }
    if (error instanceof SyntaxError) {
      throw new ProviderError("Provider returned invalid JSON");
    }
    // Raw fetch errors can contain URLs or sensitive request details.
    throw new ProviderError("Provider request failed", networkCodes.includes(error.cause?.code));
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, schema, options = {}) {
  const { timeoutMs = 8000, method = "GET", headers, body } = options;
  const request = { method, headers, body };
  let data;

  try {
    data = await requestJson(url, request, timeoutMs);
  } catch (error) {
    // Retry a temporary GET failure once. Never replay a POST automatically.
    if (method !== "GET" || !error.retryable) throw error;
    await new Promise(resolve => setTimeout(resolve, 300));
    data = await requestJson(url, request, timeoutMs);
  }

  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ProviderError("Provider response did not match the expected schema", false, "INVALID_RESPONSE");
  }
  return result.data;
}
