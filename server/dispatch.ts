import express from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { serviceClient, type Identity } from "./supabase";
import { BulkLocal, BulkRepository, summary } from "./bulk-repository";
import { runBulkJob } from "./bulk-worker";
export function validMachineSecret(
  input: string | undefined,
  expected: string | undefined,
) {
  return (
    !!expected &&
    expected.length >= 32 &&
    !!input &&
    timingSafeEqual(
      createHash("sha256").update(input).digest(),
      createHash("sha256").update(expected).digest(),
    )
  );
}
export function createDispatchRouter(file: string) {
  const router = express.Router();
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  router.post("/", async (req, res) => {
    if (process.env.SELLERPIECE_STAGING === "true")
      return res
        .status(503)
        .json({
          error: "Background dispatch is unavailable in private staging",
        });
    if (
      req.headers.origin ||
      !validMachineSecret(
        req.headers.authorization?.replace(/^Bearer /, ""),
        process.env.DISPATCH_SECRET,
      )
    )
      return res
        .status(403)
        .json({ error: "Dispatcher authorization required" });
    const { maxJobs, maxRows } = z
      .object({
        maxJobs: z.number().int().min(1).max(3).default(2),
        maxRows: z.number().int().min(1).max(100).default(100),
      })
      .strict()
      .parse(req.body ?? {});
    const started = Date.now(),
      local = new BulkLocal(file + ".bulk.json");
    res.set("Cache-Control", "no-store");
    let processed = 0;
    if (process.env.APP_MODE !== "live") {
      const repo = new BulkRepository(null, local),
        jobs = (await local.read()).jobs
          .filter(
            (j) =>
              ["queued", "processing"].includes(j.status) &&
              ["validate", "poll"].includes(j.task ?? ""),
          )
          .slice(0, maxJobs);
      for (const job of jobs) {
        if (Date.now() - started > 20000) break;
        await runBulkJob(repo, job.id, file, { maxRows, budgetMs: 20000 });
        processed++;
      }
      return res.json({
        processed,
        empty: !jobs.length,
        durationMs: Date.now() - started,
      });
    }
    const service = serviceClient(),
      eligible = await service.rpc("eligible_bulk_dispatch", {
        p_limit: maxJobs,
      });
    if (eligible.error)
      return res.status(503).json({ error: "Dispatch queue unavailable" });
    if (!eligible.data?.length) {
      await service.rpc("record_dispatch_health", {
        p_status: "succeeded",
        p_processed: 0,
      });
      return res.json({
        processed: 0,
        empty: true,
        durationMs: Date.now() - started,
      });
    }
    await service.rpc("record_dispatch_health", {
      p_status: "running",
      p_processed: 0,
    });
    const results = [];
    for (const candidate of eligible.data as {
      id: string;
      tenant_id: string;
      actor_id: string;
    }[]) {
      if (Date.now() - started > 20000) break;
      try {
        const identity: Identity = {
          userId: candidate.actor_id,
          tenantId: candidate.tenant_id,
          role: "worker",
          client: service,
        };
        const job = await runBulkJob(
          new BulkRepository(identity, local),
          candidate.id,
          file,
          { maxRows, budgetMs: 20000 },
        );
        results.push({
          id: job.id,
          status: job.status,
          revision: job.revision,
          progress: job.validationCursor ?? 0,
          total: summary(job).total,
        });
        processed++;
      } catch {
        results.push({ id: candidate.id, status: "not_claimed_or_failed" });
      }
    }
    await service.rpc("record_dispatch_health", {
      p_status: results.some((r) => r.status === "not_claimed_or_failed")
        ? "failed"
        : "succeeded",
      p_processed: processed,
      p_error: results.some((r) => r.status === "not_claimed_or_failed")
        ? "dispatch_slice_failed"
        : null,
    });
    res.json({ processed, results, durationMs: Date.now() - started });
  });
  return router;
}
