import { ProviderError } from "../utils/http.js";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function notFound(req, res, next) {
  next(new ApiError(404, "ROUTE_NOT_FOUND", "Route not found"));
}

function publicError(error) {
  // Only ApiError messages are written for clients. Keep upstream details private.
  if (error instanceof ApiError) return error;
  if (error instanceof ProviderError) {
    if (error.code === "PROVIDER_TIMEOUT") {
      return new ApiError(504, "PROVIDER_TIMEOUT", "Provider timed out. Try again later.");
    }
    return new ApiError(502, "PROVIDER_UNAVAILABLE", "Provider unavailable. Try again later.");
  }
  if (error.type === "entity.parse.failed") {
    return new ApiError(400, "INVALID_JSON", "Invalid JSON");
  }
  if (error.type === "entity.too.large") {
    return new ApiError(413, "BODY_TOO_LARGE", "Request body is too large");
  }
  if (error.status >= 400 && error.status < 500) {
    return new ApiError(error.status, "INVALID_REQUEST", "Invalid request");
  }
  return new ApiError(500, "INTERNAL_ERROR", "Internal server error");
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const { status, code, message } = publicError(error);
  res.locals.errorCode = code;
  res.status(status).json({
    success: false,
    error: { code, message, requestId: res.locals.requestId },
  });
}
