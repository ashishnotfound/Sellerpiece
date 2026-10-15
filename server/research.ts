import express from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { authenticate, requireWriter, type Identity } from "./supabase";
import { sameOrigin } from "./sessions";
import { AiEngine, type AiConfiguration } from "./ai-engine";
import { ResearchFile, ResearchRepository } from "./research-repository";
import { productFacts, tagsSchema, backendTerms } from "../src/domain/research";
import { csvExport } from "../src/domain/bulk-file-text";
const kind = z.enum(["products", "sessions", "keywords", "groups", "history"]);
const filters = z.object({
  page: z.coerce.number().int().min(1).max(2001).default(1),
  q: z.string().max(100).default(""),
  decision: z.enum(["", "suggested", "approved", "rejected"]).default(""),
  tag: z.string().max(40).default(""),
  group: z.union([z.uuid(), z.literal("")]).default(""),
  session: z.union([z.uuid(), z.literal("")]).default(""),
  task: z.enum(["", "keywords", "vision"]).default(""),
});
export function createResearchRouter(
  file: string,
  dependencies: { authenticate?: typeof authenticate; engine?: AiEngine } = {},
) {
  const router = express.Router(),
    local = new ResearchFile(file),
    engine = dependencies.engine ?? new AiEngine();
  router.use(
    sameOrigin,
    rateLimit({
      windowMs: 60000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  router.use(async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      let identity: Identity | null = null;
      if (process.env.APP_MODE === "live" || dependencies.authenticate) {
        identity = await (dependencies.authenticate ?? authenticate)(req, res);
        if (req.method !== "GET") requireWriter(identity);
      } else if (
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress ?? "",
        )
      )
        throw Object.assign(Error("Fixture research is loopback-only"), {
          status: 403,
        });
      res.locals.research = new ResearchRepository(identity, local);
      next();
    } catch (e) {
      next(e);
    }
  });
  const repo = (res: express.Response) =>
    res.locals.research as ResearchRepository;
  router.get("/config", async (_req, res) => {
    const id = repo(res).identity;
    if (!id || !["owner", "admin"].includes(id.role))
      return res.json({
        aiEnabled: false,
        canWrite: !id || ["owner", "admin"].includes(id.role),
        reason: id
          ? "Writer access is required for AI generation"
          : "AI is unavailable in fixture mode; saved research can be managed locally.",
        providers: [],
        limits: null,
      });
    const c = await engine.store.call<AiConfiguration>("ai_configuration", {
      p_actor: id.userId,
      p_tenant: id.tenantId,
    });
    res.json({
      aiEnabled: c.policy.enabled,
      canWrite: true,
      limits: c.limits,
      providers: c.providers.map((p) => ({
        id: p.id,
        model: p.settings.model,
        enabled: p.settings.enabled,
        tasks: p.settings.tasks,
        pricingConfigured:
          p.settings.currency === "USD" &&
          p.settings.estimatedInputPricePerMillion !== null &&
          p.settings.estimatedOutputPricePerMillion !== null &&
          !!p.settings.pricingSource,
      })),
      reason: !c.policy.enabled
        ? "The owner must approve AI budgets before inference."
        : !c.limits
          ? "This workspace needs an owner-approved AI allowance."
          : "",
    });
  });
  router.get("/library/:kind", async (req, res) =>
    res.json(
      await repo(res).list(
        kind.parse(req.params.kind),
        filters.parse(req.query),
      ),
    ),
  );
  router.get("/records/:kind/:id", async (req, res) =>
    res.json(
      await repo(res).get(
        z.enum(["products", "sessions"]).parse(req.params.kind),
        z.uuid().parse(req.params.id),
      ),
    ),
  );
  router.post("/products", async (req, res) => {
    const b = z
      .object({
        id: z.uuid().default(() => randomUUID()),
        revision: z.number().int().nonnegative(),
        name: z.string().trim().min(1).max(160),
        facts: productFacts,
        tags: tagsSchema,
      })
      .strict()
      .parse(req.body);
    res.json(
      await repo(res).saveProduct(b.id, b.revision, b.name, b.facts, b.tags),
    );
  });
  router.patch("/keywords/:id", async (req, res) => {
    const b = z
      .object({
        phrase: z.string().trim().min(1).max(120),
        decision: z.enum(["suggested", "approved", "rejected"]),
        tags: tagsSchema,
        groupId: z.uuid().nullable().optional(),
      })
      .strict()
      .parse(req.body);
    await repo(res).reviewKeyword(
      z.uuid().parse(req.params.id),
      b.phrase,
      b.decision,
      b.tags,
      b.groupId,
    );
    res.json({ saved: true });
  });
  router.post("/keywords", async (req, res) => {
    const b = z
      .object({
        phrase: z.string().trim().min(1).max(120),
        tags: tagsSchema,
        groupId: z.uuid().nullable().default(null),
        confirm: z.literal("SAVE PROVIDED KEYWORD"),
      })
      .strict()
      .parse(req.body);
    res.json({
      id: await repo(res).saveManualKeyword(b.phrase, b.tags, b.groupId),
    });
  });
  router.post("/groups", async (req, res) => {
    const b = z
      .object({ name: z.string().trim().min(1).max(100), tags: tagsSchema })
      .strict()
      .parse(req.body);
    res.json({ id: await repo(res).saveGroup(b.name, b.tags) });
  });
  router.post("/archive/:kind/:id", async (req, res) => {
    z.object({ confirm: z.literal(true) })
      .strict()
      .parse(req.body);
    await repo(res).archive(
      z.enum(["products", "sessions"]).parse(req.params.kind),
      z.uuid().parse(req.params.id),
    );
    res.json({ archived: true });
  });
  router.post("/approved", async (req, res) => {
    const b = z
        .object({ ids: z.array(z.uuid()).min(1).max(100) })
        .strict()
        .parse(req.body),
      rows = await repo(res).approved([...new Set(b.ids)]);
    if (rows.length !== new Set(b.ids).size)
      throw Object.assign(
        Error("Only approved keywords from this workspace may be used"),
        { status: 409 },
      );
    res.json({
      keywords: rows.map((r) => r.phrase),
      backendSearchTerms: backendTerms(rows.map((r) => r.phrase)),
      source:
        "Seller-reviewed library keywords; no marketplace metrics verified",
    });
  });
  router.post("/generate", async (req, res) => {
    const b = z
      .object({
        requestId: z.uuid(),
        task: z.enum(["keywords", "vision"]),
        facts: productFacts,
        productId: z.uuid().nullable(),
        images: z.array(z.string().max(180000)).max(2).default([]),
        consent: z.literal(true),
      })
      .strict()
      .parse(req.body);
    const repository = repo(res),
      id = repository.identity;
    if (!id)
      throw Object.assign(
        Error("Live AI requires a verified workspace and an approved budget"),
        { status: 409 },
      );
    if (b.productId) await repository.get("products", b.productId);
    const result = await engine.execute(
      id.userId,
      id.tenantId,
      b.requestId,
      b.task,
      b.facts,
      b.images,
    );
    const sessionId = await repository.materialize(
      result.requestId,
      b.productId,
      b.facts,
    );
    res.json({
      ...result,
      sessionId,
      reviewRequired: true,
      source: "ai_suggestion",
      marketplaceMetricsVerified: false,
    });
  });
  router.get("/export/:kind", async (req, res) => {
    const dataset = kind.parse(req.params.kind),
      page = await repo(res).list(dataset, filters.parse(req.query));
    const columns =
      dataset === "keywords"
        ? ["phrase", "decision", "kind", "intent", "explanation", "tags"]
        : dataset === "products"
          ? ["id", "name", "marketplace", "tags", "updated_at"]
          : dataset === "sessions"
            ? ["id", "task", "model", "updated_at"]
            : dataset === "groups"
              ? ["id", "name", "tags"]
              : ["id", "action", "target_id", "created_at"];
    res
      .set(
        "Content-Disposition",
        `attachment; filename="research-${dataset}-page.csv"`,
      )
      .type("text/csv")
      .send(
        csvExport([
          columns,
          ...page.items.map((r) =>
            columns.map((c) =>
              typeof r[c] === "object" ? JSON.stringify(r[c]) : (r[c] ?? ""),
            ),
          ),
        ]),
      );
  });
  return router;
}
