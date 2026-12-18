import { ApiError } from "./errorHandler.js";

// Each endpoint has its own fixed window and per-process counters.
export function rateLimiter(limit, windowSeconds, clock) {
  const counts = new Map();
  let resetAt = 0;
  return (req, res, next) => {
    const now = clock();
    if (now >= resetAt) {
      counts.clear();
      resetAt = now + windowSeconds;
    }
    const address = req.socket.remoteAddress;
    const count = counts.get(address) ?? 0;
    if (count >= limit) {
      res.set("Retry-After", String(resetAt - now));
      return next(new ApiError(429, "RATE_LIMITED", "Too many requests. Retry after the indicated delay."));
    }
    counts.set(address, count + 1);
    next();
  };
}
