import { z } from "zod";
import { listingDataSchema } from "./listing-validation";
export const massRowSchema = z
  .object({
    row: z.number().int().min(1).max(100000),
    // Incomplete names are retained in intake for per-product errors, never accepted as drafts.
    data: listingDataSchema.extend({ name: z.string().trim().max(200) }),
    definitionId: z.uuid().nullable(),
    localImages: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(9),
    variationDimensions: z.array(z.string().max(500)).max(5).optional(),
  })
  .strict();
export type MassRow = z.infer<typeof massRowSchema>;
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonical(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export function massRows(rows: import("./bulk-types").BulkRow[]): MassRow[] {
  return rows.map((r) => ({
    row: r.row,
    data: r.data,
    definitionId: r.definitionId,
    localImages: r.localImages ?? [],
    ...(r.variationDimensions
      ? { variationDimensions: r.variationDimensions }
      : {}),
  }));
}
