import { validate } from "./validate.js";

export function validateQuery(schema, message = "Invalid query parameters") {
  return validate("query", schema, "INVALID_QUERY", message);
}
