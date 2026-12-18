import { z } from "zod";

export const latitude = z.number().min(-90).max(90);
export const longitude = z.number().min(-180).max(180);
export const location = z.object({ latitude, longitude });
export const locationQuery = z.strictObject({
  q: z.string().trim().min(2).max(100),
});
