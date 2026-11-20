import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BulkRepository } from "./bulk-repository";
import {
  ListingRepository,
  ListingFileStore,
  listingError,
} from "./listing-repository";
import { validateBulk, generateFeed } from "./bulk-domain";
import { bulkProtectionCheck } from "./listing-protection";
import { clientFor } from "./sync";
import { serviceClient } from "./supabase";
import { previewListing, readListing } from "./listing-provider";
import { submitFeed, pollFeed } from "./bulk-feed";
import type { BulkJob } from "../src/domain/bulk-types";
import type {
  ProductDefinition,
  ListingDraft,
} from "../src/domain/listing-types";
export async function definitionsFor(j: BulkJob, repo: ListingRepository) {
  const result = new Map<string, ProductDefinition>();
  for (const id of new Set(j.rows.map((r) => r.definitionId).filter(Boolean))) {
    const d = await repo.definition(id!);
    if (d) result.set(d.id, d);
  }
  return result;
}
export async function runBulkJob(
  repo: BulkRepository,
  id: string,
  listingFile: string,
  options: { maxRows?: number; budgetMs?: number } = {},
) {
  let job = await repo.get(id);
  const now = Date.now();
  if (job.status === "processing") {
    if (Date.parse(job.leaseUntil ?? "") > now) return job;
    if (job.task !== "validate") {
      job.status = "requires_reconciliation";
      job.error =
        "Worker lease expired during an external operation. Do not resubmit.";
      job.task = null;
      return repo.save(job, job.revision);
    }
    job.status = job.attempts >= 3 ? "failed" : "queued";
    if (job.status === "failed") {
      job.error = "Validation retry limit reached after worker lease expiry";
      job.task = null;
      job.leaseToken = null;
      job.leaseUntil = null;
      return repo.save(job, job.revision);
    }
  }
  if (job.status !== "queued") return job;
  if (job.attempts >= 3 && job.task !== "poll") {
    job.status = "failed";
    job.error = "Retry limit reached";
    return repo.save(job, job.revision);
  }
  job.status = "processing";
  job.leaseToken = randomUUID();
  job.leaseUntil = new Date(
    now + (options.budgetMs ? options.budgetMs + 30000 : 30 * 60000),
  ).toISOString();
  job.attempts++;
  job = await repo.save(job, job.revision);
  const token = job.leaseToken;
  const persist = async () => {
    const current = await repo.get(id);
    if (
      current.leaseToken !== token ||
      current.status !== "processing" ||
      Date.parse(current.leaseUntil ?? "") < Date.now()
    )
      throw listingError("Worker lease changed", 409);
    job = await repo.save(job, current.revision);
  };
  try {
    const listings = new ListingRepository(
      repo.identity,
      new ListingFileStore(listingFile),
    );
    if (job.task === "validate") {
      const cursor = job.validationCursor ?? 0,
        end = Math.min(
          job.rows.length,
          cursor + (options.maxRows ?? job.rows.length),
        );
      const previous = job.rows
        .slice(0, cursor)
        .map((r) => ({ issues: r.issues, status: r.status }));
      validateBulk(job, await definitionsFor(job, listings));
      previous.forEach((r, i) => Object.assign(job.rows[i], r));
      const batch = job.rows.slice(cursor, end);
      const protection = await bulkProtectionCheck(
        repo.identity ?? undefined,
        batch.map((row) => ({
          id: job.id,
          revision: job.revision,
          updatedAt: job.updatedAt,
          data: row.data,
        })),
      );
      for (const row of batch)
        try {
          protection({
            id: job.id,
            revision: job.revision,
            updatedAt: job.updatedAt,
            data: row.data,
          });
        } catch (e) {
          row.issues.push({
            path: "/sku",
            code: "PROTECTED_OR_UNKNOWN",
            message: (e as Error).message,
          });
          row.status = "invalid";
        }
      job.validationCursor = end;
      if (end < job.rows.length) {
        job.rows.slice(end).forEach((r) => (r.status = "draft"));
        job.status = "queued";
        job.attempts = 0;
      } else {
        job.status = job.rows.every((r) => r.status === "valid")
          ? "completed"
          : job.rows.some((r) => r.status === "valid")
            ? "partially_completed"
            : "failed";
        job.task = null;
      }
    } else {
      if (
        !repo.identity ||
        process.env.AMAZON_AUTHORIZATION_VERIFIED !== "true" ||
        process.env.AMAZON_LISTINGS_WRITE_ENABLED !== "true"
      ) {
        job.status = "waiting_authorization";
        job.error =
          "Amazon authorization and live listing writes are disabled.";
      } else {
        const { client, credential } = await clientFor(
          repo.identity.tenantId,
          "sp",
        );
        if (
          !credential.seller_id ||
          credential.seller_id !== job.sellerId ||
          credential.marketplace !== job.marketplace
        )
          throw listingError("Seller/marketplace authorization changed", 409);
        if (job.task === "poll") await pollFeed(client, job);
        else {
          if (job.report?.stage === "submit_intent" || job.feedId)
            throw listingError(
              "Existing submission requires reconciliation",
              409,
            );
          const definitions = await definitionsFor(job, listings);
          validateBulk(job, definitions);
          const feed = generateFeed(job, job.sellerId!);
          const snapshots = job.rows.map((row) => ({
            id: job.id,
            revision: job.revision,
            updatedAt: job.updatedAt,
            data: row.data,
          }));
          const protectedCheck = await bulkProtectionCheck(
            repo.identity,
            snapshots,
          );
          for (const row of job.rows) {
            const d: ListingDraft = {
              id: job.id,
              revision: job.revision,
              updatedAt: job.updatedAt,
              data: row.data,
            };
            const def = definitions.get(row.definitionId!);
            if (def?.sellerId !== job.sellerId)
              throw listingError("Definition belongs to another seller", 409);
            protectedCheck(d);
            const preview = await previewListing(client, job.sellerId!, d);
            if (
              !["VALID", "ACCEPTED"].includes(preview.status) ||
              preview.issues.some((i) => i.severity === "ERROR")
            )
              throw listingError(
                `Row ${row.row}: Amazon preview needs correction`,
                409,
              );
            let missing = false;
            try {
              await readListing(client, job.sellerId!, d);
            } catch (e) {
              if ((e as { statusCode?: number }).statusCode === 404)
                missing = true;
              else throw e;
            }
            if (!missing)
              throw listingError(
                `Row ${row.row}: existing Amazon SKU; use a separately authorized update workflow`,
                409,
              );
          }
          // Recheck all family protections immediately before creating the feed.
          const finalProtection = await bulkProtectionCheck(
            repo.identity,
            snapshots,
          );
          snapshots.forEach(finalProtection);
          const submitted = await submitFeed(
            client,
            job.marketplace,
            feed,
            async () => {
              const reserved = await serviceClient().rpc(
                "reserve_bulk_listing_feed",
                {
                  p_actor: repo.identity!.userId,
                  p_tenant: repo.identity!.tenantId,
                  p_id: job.id,
                  p_revision: job.revision,
                  p_lease: token,
                },
              );
              if (reserved.error)
                throw listingError(
                  "SKUs are reserved by another job or the worker lease changed. Review before submitting.",
                  409,
                );
              job.report = { stage: "submit_intent" };
              await persist();
            },
          );
          job.feedId = submitted.feedId;
          job.rows.forEach((r) => (r.status = "submitted"));
          job.status = "queued";
          job.task = "poll";
          job.attempts = 0;
        }
      }
    }
  } catch (e) {
    job.status =
      job.report?.stage === "submit_intent" || job.feedId
        ? "requires_reconciliation"
        : "failed";
    job.task = null;
    job.error = (e as { status?: number }).status
      ? (e as Error).message
      : "Processing failed. Review the job before retrying.";
  }
  // Final save still uses compare-and-swap; a cancelled or superseded lease cannot commit.
  const current = await repo.get(id);
  if (current.leaseToken !== token || current.status !== "processing")
    return current;
  job.leaseToken = null;
  job.leaseUntil = null;
  return repo.save(job, current.revision);
}
type EligibleBulkJob = { tenant_id: string; id: string; actor_id: string };

export async function eligibleBulkWorkerJobs(
  client: Pick<SupabaseClient, "rpc">,
): Promise<EligibleBulkJob[]> {
  // The service client bypasses RLS. This RPC checks the actor's current
  // approved writer membership before the worker can claim a job.
  const result = await client.rpc("eligible_bulk_dispatch", { p_limit: 3 });
  if (result.error) throw Error("Bulk dispatch queue unavailable");
  return (result.data ?? []) as EligibleBulkJob[];
}

export function startBulkWorker(
  repoLocal: BulkRepository,
  listingFile: string,
) {
  let active = false;
  const timer = setInterval(async () => {
    if (active) return;
    active = true;
    try {
      if (process.env.APP_MODE === "live") {
        const client = serviceClient();
        for (const j of await eligibleBulkWorkerJobs(client))
          try {
            await runBulkJob(
              new BulkRepository(
                {
                  userId: j.actor_id,
                  tenantId: j.tenant_id,
                  role: "worker",
                  client,
                },
                repoLocal.local,
              ),
              j.id,
              listingFile,
            );
          } catch {
            /* Revoked actors cannot execute; continue servicing other tenants. */
          }
      } else
        for (const j of (await repoLocal.local.read()).jobs
          .filter((j) => ["queued", "processing"].includes(j.status))
          .slice(0, 5))
          await runBulkJob(repoLocal, j.id, listingFile);
    } catch {
      /* No tokens, document URLs or row facts in worker logs. Durable state is retried on the next tick. */
    } finally {
      active = false;
    }
  }, 15000);
  timer.unref();
  return () => clearInterval(timer);
}
