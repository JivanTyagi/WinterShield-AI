import { ApiError } from "./errorHandler.js";

export function security(origins, gatewayCors = false) {
  return (req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    });
    res.vary("Origin");
    const origin = req.get("Origin");
    if (!origin) return next();
    if (!origins.includes(origin)) {
      return next(new ApiError(403, "ORIGIN_DENIED", "Origin is not permitted."));
    }
    if (gatewayCors) return next();
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Access-Control-Expose-Headers", "X-Request-Id, X-Cache, Retry-After");
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Methods", "GET, POST");
      res.set("Access-Control-Allow-Headers", "Content-Type");
      return res.status(204).end();
    }
    next();
  };
}
