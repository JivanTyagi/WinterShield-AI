import { ApiError } from "./errorHandler.js";

export function validateQuery(schema, message = "Invalid query parameters") {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return next(new ApiError(400, "INVALID_QUERY", message));
    }

    res.locals.query = result.data;
    next();
  };
}
