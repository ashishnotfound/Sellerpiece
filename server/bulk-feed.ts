import { z } from "zod";
import { gunzipSync } from "node:zlib";
import { AmazonClient, marketplaces } from "./amazon";
import { listingError } from "./listing-repository";
import type { BulkJob } from "../src/domain/bulk-types";
import { assertReportSchema } from "./bulk-feed-schema";
export const feedDocumentSchema = z.object({
  feedDocumentId: z.string().min(1),
  url: z.url(),
});
function safeDocumentUrl(s: string) {
  const u = new URL(s);
  if (
    u.protocol !== "https:" ||
    !u.hostname.endsWith(".amazonaws.com") ||
    u.username ||
    u.password ||
    u.port
  )
    throw listingError("Amazon returned an unsupported document host", 502);
  return u;
}
async function bytes(response: Response, max = 10 * 1024 * 1024) {
  if (!response.ok || !response.body)
    throw listingError("Amazon feed document transfer failed", 502);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      length += r.value.length;
      if (length > max)
        throw listingError("Amazon report exceeds safe download limit", 502);
      chunks.push(r.value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}
export async function submitFeed(
  client: AmazonClient,
  market: "IN" | "US",
  feed: unknown,
  beforeCreate: () => Promise<void>,
  fetcher: typeof fetch = fetch,
) {
  const d = feedDocumentSchema.parse(
    await client.request(
      "/feeds/2021-06-30/documents",
      {},
      {
        method: "POST",
        body: JSON.stringify({
          contentType: "application/json; charset=UTF-8",
        }),
      },
      false,
    ),
  );
  const upload = await fetcher(safeDocumentUrl(d.url), {
    method: "PUT",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(feed),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!upload.ok) throw listingError("Feed document upload failed", 502);
  // The durable intent MUST commit before this non-idempotent provider operation.
  await beforeCreate();
  return z.object({ feedId: z.string().min(1) }).parse(
    await client.request(
      "/feeds/2021-06-30/feeds",
      {},
      {
        method: "POST",
        body: JSON.stringify({
          feedType: "JSON_LISTINGS_FEED",
          marketplaceIds: [marketplaces[market].id],
          inputFeedDocumentId: d.feedDocumentId,
        }),
      },
      false,
    ),
  );
}
const reportSchema = z
  .object({
    header: z
      .object({ sellerId: z.string(), feedId: z.string() })
      .passthrough(),
    summary: z
      .object({
        errors: z.number().int().nonnegative(),
        warnings: z.number().int().nonnegative(),
        messagesProcessed: z.number().int().nonnegative(),
        messagesAccepted: z.number().int().nonnegative(),
        messagesInvalid: z.number().int().nonnegative(),
      })
      .passthrough(),
    issues: z
      .array(
        z
          .object({
            messageId: z.number().int().optional(),
            severity: z.string(),
            code: z.string().optional(),
            message: z.string(),
            sku: z.string().optional(),
            attributeName: z.string().optional(),
            attributeNames: z.array(z.string()).optional(),
          })
          .passthrough(),
      )
      .default([]),
  })
  .passthrough();
export function applyProcessingReport(job: BulkJob, raw: unknown) {
  assertReportSchema(raw);
  const report = reportSchema.parse(raw),
    s = report.summary;
  if (
    s.messagesProcessed !== job.rows.length ||
    s.messagesAccepted + s.messagesInvalid !== job.rows.length ||
    s.messagesInvalid > s.messagesProcessed ||
    report.issues.some(
      (i) =>
        i.messageId !== undefined &&
        (i.messageId < 1 || i.messageId > job.rows.length),
    ) ||
    report.header.sellerId !== job.sellerId ||
    report.header.feedId !== job.feedId ||
    report.issues.some(
      (i) =>
        i.messageId !== undefined &&
        i.sku &&
        i.sku !== job.rows[i.messageId - 1]?.data.sku,
    )
  )
    throw listingError(
      "Feed report scope/count mismatch. Reconciliation required.",
      409,
    );
  if (
    report.issues.some(
      (i) => i.severity === "ERROR" && i.messageId === undefined,
    )
  )
    throw listingError("Feed-level error requires manual reconciliation", 409);
  const failed = new Set(
    report.issues.filter((i) => i.severity === "ERROR").map((i) => i.messageId),
  );
  if (failed.size !== s.messagesInvalid)
    throw listingError(
      "Feed report does not identify all invalid messages",
      409,
    );
  job.rows.forEach((r, i) => {
    r.status = failed.has(i + 1) ? "failed" : "processed";
    r.issues = report.issues
      .filter((e) => e.messageId === i + 1)
      .map((e) => ({
        path: e.attributeName ?? e.attributeNames?.join(",") ?? "",
        code: e.code ?? "PROCESSING_ISSUE",
        message: e.message,
      }));
  });
  job.report = report;
  job.status =
    s.messagesInvalid === 0
      ? "completed"
      : s.messagesAccepted > 0
        ? "partially_completed"
        : "failed";
  job.task = null;
  return job;
}
export async function pollFeed(
  client: AmazonClient,
  job: BulkJob,
  fetcher: typeof fetch = fetch,
) {
  const status = z
    .object({
      feedId: z.string(),
      processingStatus: z.enum([
        "IN_QUEUE",
        "IN_PROGRESS",
        "DONE",
        "CANCELLED",
        "FATAL",
      ]),
      resultFeedDocumentId: z.string().optional(),
    })
    .parse(
      await client.request(
        "/feeds/2021-06-30/feeds/" + encodeURIComponent(job.feedId!),
      ),
    );
  if (status.feedId !== job.feedId)
    throw listingError("Feed identity mismatch", 409);
  if (["CANCELLED", "FATAL"].includes(status.processingStatus)) {
    job.status = "failed";
    job.error = "Amazon feed " + status.processingStatus;
    job.task = null;
    return job;
  }
  if (status.processingStatus !== "DONE") {
    job.status = "queued";
    job.task = "poll";
    return job;
  }
  if (!status.resultFeedDocumentId)
    throw listingError("Completed feed has no processing report", 409);
  const d = feedDocumentSchema
    .extend({ compressionAlgorithm: z.enum(["GZIP"]).optional() })
    .parse(
      await client.request(
        "/feeds/2021-06-30/documents/" +
          encodeURIComponent(status.resultFeedDocumentId),
      ),
    );
  let body = await bytes(
    await fetcher(safeDocumentUrl(d.url), {
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    }),
  );
  if (d.compressionAlgorithm === "GZIP")
    body = gunzipSync(body, { maxOutputLength: 10 * 1024 * 1024 });
  return applyProcessingReport(job, JSON.parse(body.toString("utf8")));
}
