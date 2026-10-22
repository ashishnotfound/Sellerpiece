import { z } from "zod";
import { listingDataSchema, safeJson } from "./listing-validation";
import { portableBatch } from "./mass-editor";
import { LocalDrafts, type LocalScope } from "./local-drafts";
import { validateLocalImage } from "./listing-images";
import type { BulkJob } from "./bulk-types";
// Recovery accepts unfinished local names; strict listing validation is mandatory at handoff.
const localListingSchema = listingDataSchema.extend({
  name: z.string().max(200),
});
const rowSchema = z.object({
  row: z.number().int().min(1),
  data: localListingSchema,
  definitionId: z.uuid().nullable(),
  localImages: z
    .array(z.string().regex(/^[a-f0-9]{64}$/))
    .max(9)
    .default([]),
  overrides: z.array(z.string().max(200)).max(250).default([]),
  variationDimensions: z.array(z.string().max(500)).max(5).optional(),
});
export async function exportRecovery(
  store: LocalDrafts,
  scope: LocalScope,
  job: BulkJob,
) {
  const assets: Record<string, { type: string; base64: string }> = {};
  let bytes = 0;
  for (const id of new Set(job.rows.flatMap((r) => r.localImages ?? []))) {
    const blob = await store.image(scope, job.id, id);
    if (!blob)
      throw Error("A local image is missing. Restore it before export.");
    bytes += blob.size;
    if (bytes > 100 * 1024 * 1024)
      throw Error(
        "Portable export supports 100 MiB of images. Split this batch.",
      );
    const a = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < a.length; i += 32768)
      binary += String.fromCharCode(...a.subarray(i, i + 32768));
    assets[id] = { type: blob.type, base64: btoa(binary) };
  }
  return new Blob(
    [
      JSON.stringify({
        format: "sellerpiece-local-batch",
        version: 1,
        job: portableBatch(job),
        assets,
      }),
    ],
    { type: "application/json" },
  );
}
export async function importRecovery(
  store: LocalDrafts,
  scope: LocalScope,
  file: File,
) {
  if (file.size > 160 * 1024 * 1024)
    throw Error("Recovery file exceeds 160 MiB");
  const raw = JSON.parse(await file.text());
  if (raw.format !== "sellerpiece-local-batch" || raw.version !== 1)
    throw Error("Unsupported recovery format");
  const rows = z.array(rowSchema).max(500).parse(raw.job?.rows);
  if (new Set(rows.map((r) => r.row)).size !== rows.length)
    throw Error("Duplicate row identities");
  const market = z.enum(["IN", "US"]).parse(raw.job?.marketplace);
  const shared = localListingSchema.parse(raw.job?.creation?.shared);
  if (
    rows.some((r) => r.data.marketplace !== market) ||
    shared.marketplace !== market
  )
    throw Error("Recovery marketplace mismatch");
  safeJson(shared.attributes);
  const job: BulkJob = {
    ...portableBatch(raw.job),
    id: crypto.randomUUID(),
    marketplace: market,
    revision: 1,
    filename: String(raw.job.filename ?? "Recovered batch").slice(0, 200),
    columns: [],
    mapping: [],
    history: [],
    redo: [],
    status: "draft",
    task: null,
    requestId: null,
    feedId: null,
    sellerId: null,
    leaseToken: null,
    leaseUntil: null,
    attempts: 0,
    error: null,
    report: null,
    updatedAt: new Date().toISOString(),
    creation: {
      version: 1,
      shared,
      confirmed: false,
      recovered: true,
      definitionId: z
        .uuid()
        .nullable()
        .optional()
        .parse(raw.job?.creation?.definitionId),
    },
    rows: rows.map((r) => ({
      ...r,
      source: {},
      issues: [],
      provenance: {},
      status: "draft",
    })),
  };
  const assets = z
    .record(
      z.string(),
      z.object({
        type: z.enum(["image/png", "image/jpeg"]),
        base64: z.string().max(7000000),
      }),
    )
    .parse(raw.assets);
  let total = 0;
  for (const id of new Set(rows.flatMap((r) => r.localImages))) {
    const item = assets[id];
    if (!item) throw Error("Recovery is missing an image");
    const blob = new Blob(
      [Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0))],
      { type: item.type },
    );
    total += blob.size;
    if (total > 100 * 1024 * 1024)
      throw Error("Recovery images exceed 100 MiB");
    const v = await validateLocalImage(blob);
    if (v.id !== id) throw Error("Recovery image checksum mismatch");
    await store.putImage(scope, job.id, id, blob);
  }
  await store.save(scope, job);
  return job;
}
