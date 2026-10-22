import type { BulkJob } from "./bulk-types";
import { massRows, canonical } from "./mass-contract";
import { imageHash } from "./listing-images";
import { LocalDrafts, type LocalScope } from "./local-drafts";
export async function submitMass(
  job: BulkJob,
  scope: LocalScope,
  store: LocalDrafts,
  onCheckpoint: (j: BulkJob) => Promise<void>,
  progress: (s: string) => void,
  signal?: AbortSignal,
) {
  async function request<T>(
    path: string,
    body: unknown,
    method: string,
  ): Promise<T> {
    signal?.throwIfAborted();
    const response = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Tenant-ID": scope.tenantId,
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(
        data.error ?? "Submission failed; local recovery is retained",
      );
    return data;
  }
  const rows = massRows(job.rows),
    manifest = await imageHash(new Blob([canonical(rows)]));
  if (new Blob([JSON.stringify(rows)]).size > 12 * 1024 * 1024)
    throw Error(
      "Batch product metadata exceeds 12 MiB. Split this batch before submitting.",
    );
  let imageBytes = 0;
  for (const hash of new Set(rows.flatMap((r) => r.localImages))) {
    const blob = await store.image(scope, job.id, hash);
    if (!blob)
      throw Error("A local image is missing. Restore it before Mass Submit.");
    imageBytes += blob.size;
  }
  if (imageBytes > 100 * 1024 * 1024)
    throw Error(
      "Batch images exceed 100 MiB. Split this batch before submitting.",
    );
  const id = job.creation?.submissionId ?? crypto.randomUUID();
  const snapshot = structuredClone(job);
  snapshot.creation!.submissionId = id;
  snapshot.creation!.submittedRevision = job.revision;
  await onCheckpoint(snapshot);
  let cloud = await request<BulkJob>(
    "/api/bulk-listings/mass",
    {
      requestId: id,
      marketplace: job.marketplace,
      total: rows.length,
      manifest,
      confirm: "MASS SUBMIT DRAFTS",
    },
    "POST",
  );
  if (!cloud.mass?.sealed) {
    for (let offset = cloud.rows.length; offset < rows.length;) {
      const chunk = rows.slice(offset, offset + 20);
      while (
        new Blob([JSON.stringify({ offset, rows: chunk })]).size >
        2.5 * 1024 * 1024
      )
        chunk.pop();
      if (!chunk.length)
        throw Error("A product exceeds the bounded upload size");
      progress(
        `Server acknowledged ${offset} of ${rows.length} product records`,
      );
      await request<BulkJob>(
        "/api/bulk-listings/mass/" + id + "/rows",
        { offset, rows: chunk },
        "PUT",
      );
      offset += chunk.length;
    }
    const images = [...new Set(rows.flatMap((r) => r.localImages))];
    let size = 0;
    for (let n = 0; n < images.length; n++) {
      signal?.throwIfAborted();
      const hash = images[n],
        blob = await store.image(scope, job.id, hash);
      if (!blob)
        throw Error(
          "Local image missing; restore or replace it before submitting",
        );
      size += blob.size;
      if (size > 100 * 1024 * 1024)
        throw Error("Batch images exceed 100 MiB; split this batch");
      const res = await fetch(
        "/api/bulk-listings/mass/" + id + "/images/" + hash,
        {
          method: "PUT",
          signal,
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Tenant-ID": scope.tenantId,
          },
          body: blob,
        },
      );
      if (!res.ok)
        throw Error(
          (await res.json()).error ??
            "Image upload failed. Local images are retained.",
        );
      progress(
        `Server acknowledged ${n + 1} of ${images.length} unique images`,
      );
    }
    cloud = await request<BulkJob>(
      "/api/bulk-listings/mass/" + id + "/seal",
      { confirm: "VALIDATE AND SAVE DRAFTS" },
      "POST",
    );
  }
  while (cloud.mass!.cursor < cloud.rows.length) {
    cloud = await request<BulkJob>(
      "/api/bulk-listings/mass/" + id + "/process",
      {},
      "POST",
    );
    progress(
      `Processed ${cloud.mass!.cursor} of ${cloud.rows.length}; ${Object.keys(cloud.mass!.accepted).length} drafts durably accepted`,
    );
  }
  return cloud;
}
