import { z } from "zod";

// The health check takes no query parameters.
export const healthQuery = z.strictObject({});
