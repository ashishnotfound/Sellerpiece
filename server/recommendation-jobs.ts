import { z } from "zod";
export const recommendationSubmission = z
  .object({
    key: z.uuid(),
    productIds: z
      .array(z.string().min(1).max(200))
      .min(1)
      .max(7500)
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate listings"),
    semantics: z.literal("independent_batches"),
  })
  .strict();
