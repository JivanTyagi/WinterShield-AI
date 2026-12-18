import { randomUUID } from "node:crypto";

export function requestId(req, res, next) {
  res.locals.requestId = randomUUID();
  res.set("X-Request-Id", res.locals.requestId);
  next();
}
