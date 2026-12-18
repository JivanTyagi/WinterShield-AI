import { ApiError } from "./errorHandler.js";

export function validate(source, schema, code, message) {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const field = result.error.issues[0].path.join(".");
      const detail = typeof message === "function" ? message(field) : message;
      return next(new ApiError(400, code, detail));
    }
    res.locals[source] = result.data;
    next();
  };
}
