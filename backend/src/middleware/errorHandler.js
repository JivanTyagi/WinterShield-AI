import { ZodError } from "zod";

export function notFound(req, res) {
  res.status(404).json({ error: "Route not found" });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    return res.status(400).json({ error: "Invalid query parameters" });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: "Invalid request" });
  }

  res.status(500).json({ error: "Internal server error" });
}
