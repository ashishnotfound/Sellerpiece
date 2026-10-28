import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { authenticate, requireWriter, type Identity } from "./supabase";
import { sameOrigin } from "./sessions";
import { listingDataSchema, safeJson } from "./listing-domain";
import {
  ListingRepository,
  ListingFileStore,
  listingError,
} from "./listing-repository";
import {
  BulkRepository,
  BulkLocal,
  newBulkJob,
  summary,
  checkpoint,
} from "./bulk-repository";
import { importListings, MAX_UPLOAD, csvExport } from "./bulk-import";
import {
  applyMapping,
  suggestMapping,
  schemaDestinations,
  validateBulk,
  generateFeed,
  setPath,
  getPath,
} from "./bulk-domain";
import { definitionsFor, runBulkJob } from "./bulk-worker";
import { bulkProtectionCheck } from "./listing-protection";
import type { BulkJob } from "../src/domain/bulk-types";
import { ResearchRepository, ResearchFile } from "./research-repository";
import { createMassRouter } from "./mass-listings";
const mappingSchema = z
  .array(
    z
      .object({
        column: z.string().max(200),
        destination: z.string().max(500),
        mode: z.enum(["text", "json"]),
        confirmed: z.boolean(),
      })
      .strict(),
  )
  .max(200);
const attributes = z.record(z.string(), z.unknown()).refine((v) => {
  try {
    safeJson(v);
    return true;
  } catch {
    return false;
  }
}, "Unsafe or oversized attributes");
const revision = z.number().int().min(1);
const selection = z.array(z.number().int().min(1)).max(5000);
export function createBulkRouter(local: BulkLocal, listingFile: string) {
  const router = express.Router(),
    listingLocal = new ListingFileStore(listingFile);
  router.use(sameOrigin);
  const stagingWorkerGuard: express.RequestHandler = (req, res, next) => {
    if (
      process.env.SELLERPIECE_STAGING === "true" &&
      req.method === "POST" &&
      /^\/[^/]+\/(validate|run|resume|submit|retry-failed)$/.test(req.path)
    )
      return res.status(503).json({
        error:
          "Background bulk processing is unavailable in private staging. Use Local Bulk Builder and draft saves; Amazon publishing remains disabled.",
      });
    next();
  };
  router.use(async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      let id: Identity | null = null;
      if (process.env.APP_MODE === "live") {
        id = await authenticate(req, res);
        if (req.method !== "GET") requireWriter(id);
      } else if (
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress ?? "",
        )
      )
        throw listingError("Local bulk jobs are loopback-only", 403);
      res.locals.bulk = new BulkRepository(id, local);
      res.locals.listings = new ListingRepository(id, listingLocal);
      next();
    } catch (e) {
      next(e);
    }
  });
  router.use(stagingWorkerGuard);
  const repo = (res: express.Response) => res.locals.bulk as BulkRepository;
  const listings = (res: express.Response) =>
    res.locals.listings as ListingRepository;
  // Fixture storage partitions new intakes from retained legacy workbook/history payloads.
  // Live mode continues to use the same tenant-isolated bulk table and repository.
  const massLocal = new BulkLocal(listingFile + ".mass.json");
  router.use(
    "/mass",
    createMassRouter(
      (res) => new BulkRepository(repo(res).identity, massLocal),
      listings,
      listingFile + ".media",
    ),
  );
  const current = async (req: express.Request, res: express.Response) => {
    const j = await repo(res).get(z.uuid().parse(req.params.id));
    if (j.mass)
      throw listingError(
        "Use the Mass Submit recovery workflow for this immutable draft intake. Amazon publishing is separate.",
        423,
      );
    if (j.revision !== revision.parse(req.body.revision))
      throw listingError("Bulk job changed; reload before saving");
    return j;
  };
  const editable = (j: BulkJob) => {
    if (
      ["queued", "processing", "cancelled", "requires_reconciliation"].includes(
        j.status,
      ) ||
      j.requestId ||
      j.feedId
    )
      throw listingError(
        "Job is locked. Review or copy failed rows before editing.",
      );
  };
  const picked = (j: BulkJob, ids: number[]) => {
    if (!ids.length) return j.rows;
    if (ids.some((id) => !j.rows.some((r) => r.row === id)))
      throw listingError("Selection contains unknown rows", 400);
    return j.rows.filter((r) => ids.includes(r.row));
  };
  const uploadLimit = rateLimit({
    windowMs: 60000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
  router.post(
    "/import",
    uploadLimit,
    express.raw({ type: "application/octet-stream", limit: MAX_UPLOAD }),
    async (req, res) => {
      const filename = z
          .string()
          .min(1)
          .max(200)
          .regex(/^[^/\\\r\n]+$/)
          .parse(req.query.filename),
        market = z.enum(["IN", "US"]).parse(req.query.marketplace);
      if (!Buffer.isBuffer(req.body))
        throw listingError("Upload the original file as binary data", 400);
      const parsed = await importListings(req.body, filename, market),
        j = newBulkJob(filename, market, parsed.columns, parsed.rows);
      j.mapping = suggestMapping(j.columns);
      res.status(201).json(
        summary(
          await repo(res).save(j, 0, {
            filename,
            content: req.body.toString("base64"),
            checksum: parsed.checksum,
          }),
        ),
      );
    },
  );
  router.get("/", async (req, res) =>
    res.json(
      await repo(res).list(
        z.coerce
          .number()
          .int()
          .min(1)
          .max(10000)
          .default(1)
          .parse(req.query.page),
      ),
    ),
  );
  router.get("/templates", async (_req, res) =>
    res.json(await repo(res).templates()),
  );
  router.get("/local-context", (_req, res) => {
    const identity = repo(res).identity;
    res.json({
      userId: identity?.userId ?? "fixture-owner",
      tenantId: identity?.tenantId ?? "fixture",
      canWrite: !identity || ["owner", "admin"].includes(identity.role),
    });
  });
  router.post(
    "/local-backup",
    uploadLimit,
    express.raw({ type: "application/octet-stream", limit: "3mb" }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body))
        throw listingError(
          "Send the local draft as a bounded binary JSON snapshot",
          400,
        );
      let raw: unknown;
      try {
        raw = JSON.parse(req.body.toString("utf8"));
      } catch {
        throw listingError("Invalid local snapshot JSON", 400);
      }
      const b = z
        .object({
          filename: z.string().min(1).max(200),
          marketplace: z.enum(["IN", "US"]),
          columns: z.array(z.string().max(200)).max(200),
          mapping: mappingSchema,
          rows: z
            .array(
              z
                .object({
                  row: z.number().int().min(1),
                  source: z.record(z.string(), z.string().max(20000)),
                  data: listingDataSchema,
                  definitionId: z.uuid().nullable(),
                  variationDimensions: z
                    .array(z.string().max(500))
                    .max(5)
                    .optional(),
                })
                .strict(),
            )
            .min(1)
            .max(5000),
        })
        .strict()
        .parse(raw);
      if (
        new Set(b.rows.map((r) => r.row)).size !== b.rows.length ||
        b.rows.some((r) => r.data.marketplace !== b.marketplace)
      )
        throw listingError(
          "Duplicate row identities or marketplace mismatch",
          400,
        );
      const rows = b.rows.map((r) => ({
          ...r,
          issues: [],
          provenance: { backup: "Explicit local snapshot backup" },
          status: "draft" as const,
        })),
        job = newBulkJob(b.filename, b.marketplace, b.columns, rows);
      job.mapping = b.mapping;
      const defs = await definitionsFor(job, listings(res));
      if (b.rows.some((r) => r.definitionId && !defs.has(r.definitionId)))
        throw listingError("Definition is not owned by this workspace", 400);
      res.status(201).json(summary(await repo(res).save(job, 0)));
    },
  );
  router.post("/templates", async (req, res) => {
    const t = z
      .object({
        name: z.string().trim().min(1).max(100),
        marketplace: z.enum(["IN", "US"]),
        productType: z.string().max(100),
        mapping: mappingSchema,
        attributes,
      })
      .strict()
      .parse(req.body);
    res.json(await repo(res).saveTemplate({ ...t, id: randomUUID() }));
  });
  router.get("/definitions", async (_req, res) => {
    const id = repo(res).identity;
    if (!id)
      return res.json(
        (await listingLocal.read()).definitions.map((d) => ({
          ...d,
          destinations: schemaDestinations(d),
        })),
      );
    const r = await id.client
      .from("listing_definitions")
      .select("id")
      .eq("tenant_id", id.tenantId)
      .order("fetched_at", { ascending: false })
      .limit(100);
    if (r.error) throw listingError("Definitions unavailable", 503);
    const defs = await Promise.all(
      (r.data ?? []).map((v) => listings(res).definition(v.id)),
    );
    res.json(
      defs
        .filter(Boolean)
        .map((d) => ({ ...d!, destinations: schemaDestinations(d!) })),
    );
  });
  router.get("/:id", async (req, res) => {
    const j = await repo(res).get(z.uuid().parse(req.params.id)),
      p = z.coerce.number().int().min(1).default(1).parse(req.query.page),
      q = z.string().max(100).default("").parse(req.query.q).toLowerCase(),
      filter = z
        .enum(["all", "invalid", "valid", "family"])
        .default("all")
        .parse(req.query.filter),
      sort = z.enum(["row", "sku"]).default("row").parse(req.query.sort);
    let rows = j.rows.filter(
      (r) =>
        (r.data.sku + " " + r.data.name).toLowerCase().includes(q) &&
        (filter === "all" || filter === "family"
          ? filter !== "family" ||
            ["parent", "child"].includes(r.data.creationType)
          : r.status === filter),
    );
    if (sort === "sku")
      rows = rows.sort((a, b) => a.data.sku.localeCompare(b.data.sku));
    res.json({
      job: summary(j),
      rows: rows.slice((p - 1) * 50, p * 50),
      filteredTotal: rows.length,
      history: j.history.map((h) => h.reason),
      canRedo: j.redo.length > 0,
      report: j.report,
    });
  });
  router.get("/:id/original", async (req, res) => {
    const f = await repo(res).file(z.uuid().parse(req.params.id));
    if (!f) throw listingError("Original file unavailable", 404);
    res.set(
      "Content-Disposition",
      "attachment; filename*=UTF-8''" + encodeURIComponent(f.filename),
    );
    res.type("application/octet-stream").send(Buffer.from(f.content, "base64"));
  });
  router.post("/:id/mapping", async (req, res) => {
    const body = z
      .object({
        revision,
        mapping: mappingSchema,
        definitionId: z.uuid().nullable(),
        rows: selection.default([]),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    const def = body.definitionId
      ? await listings(res).definition(body.definitionId)
      : undefined;
    if (body.definitionId && (!def || def.marketplace !== j.marketplace))
      throw listingError("Definition scope mismatch", 400);
    checkpoint(j, "Column mapping");
    const mappedRows = picked(j, body.rows);
    mappedRows.forEach((r) => (r.definitionId = body.definitionId));
    applyMapping(
      { ...j, rows: mappedRows },
      body.mapping,
      await definitionsFor(j, listings(res)),
    );
    j.mapping = body.mapping;
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/edit", async (req, res) => {
    const b = z
      .object({
        revision,
        rows: selection,
        path: z.string().max(500),
        value: z.unknown(),
        emptyOnly: z.boolean().default(false),
        confirmOverwrite: z.boolean().default(false),
        replace: z
          .object({
            find: z.string().min(1).max(1000),
            with: z.string().max(1000),
          })
          .optional(),
        sourceRow: z.number().int().optional(),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    if (!b.emptyOnly && !b.confirmOverwrite)
      throw listingError(
        "Confirm overwrite before replacing existing values",
        400,
      );
    const defs = await definitionsFor(j, listings(res));
    checkpoint(j, "Bulk edit " + b.path);
    for (const r of picked(j, b.rows)) {
      const isAttr = b.path.startsWith("attributes:"),
        p = b.path.slice(11),
        key = b.path.slice(5);
      if (
        !isAttr &&
        ![
          "sku",
          "name",
          "productType",
          "creationType",
          "asin",
          "parentSku",
          "notes",
        ].includes(key)
      )
        throw listingError("Unknown editable field", 400);
      if (isAttr) {
        const def = r.definitionId ? defs.get(r.definitionId) : undefined;
        if (!def || !schemaDestinations(def).some((d) => d.path === p))
          throw listingError(
            "Attribute destination requires this row’s schema",
            400,
          );
      }
      const old = isAttr
        ? getPath(r.data.attributes, p)
        : r.data[key as keyof typeof r.data];
      if (b.emptyOnly && old !== undefined && old !== null && old !== "")
        continue;
      const source = b.sourceRow
        ? j.rows.find((row) => row.row === b.sourceRow)
        : undefined;
      if (b.sourceRow && !source)
        throw listingError("Fill-down source row unavailable", 400);
      const value = source
        ? isAttr
          ? getPath(source.data.attributes, p)
          : source.data[key as keyof typeof source.data]
        : b.replace
          ? String(old ?? "").replaceAll(b.replace.find, b.replace.with)
          : b.value;
      safeJson(value);
      if (isAttr) setPath(r.data.attributes, p, value);
      else Object.assign(r.data, { [key]: value });
      r.data = listingDataSchema.parse(r.data);
      r.provenance[b.path] =
        "Explicit seller bulk edit at " + new Date().toISOString();
    }
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/research-keywords", async (req, res) => {
    const b = z
      .object({
        revision,
        rows: selection.min(1),
        keywordIds: z.array(z.uuid()).min(1).max(100),
        confirm: z.literal(true),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    const research = new ResearchRepository(
      repo(res).identity,
      new ResearchFile(listingFile + ".research.json"),
    );
    const keywords = await research.approved([...new Set(b.keywordIds)]);
    if (keywords.length !== new Set(b.keywordIds).size)
      throw listingError(
        "Only approved keywords from this workspace can be applied",
        409,
      );
    checkpoint(j, "Approved research keywords");
    for (const row of picked(j, b.rows)) {
      row.data.keywords = [
        ...new Set([...row.data.keywords, ...keywords.map((k) => k.phrase)]),
      ];
      row.data = listingDataSchema.parse(row.data);
      row.provenance["data.keywords"] =
        "Seller applied approved research library keywords";
    }
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/paste", async (req, res) => {
    const b = z
      .object({
        revision,
        changes: z
          .array(
            z
              .object({ row: z.number().int(), data: listingDataSchema })
              .strict(),
          )
          .min(1)
          .max(50),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    checkpoint(j, "Grid paste / edit");
    for (const c of b.changes) {
      const r = j.rows.find((r) => r.row === c.row);
      if (!r || c.data.marketplace !== j.marketplace)
        throw listingError("Unknown row or marketplace mismatch", 400);
      r.data = c.data;
      r.provenance.grid = "Explicit seller grid edit";
    }
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/history", async (req, res) => {
    const b = z
      .object({ revision, direction: z.enum(["undo", "redo"]) })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    const from = b.direction === "undo" ? j.history : j.redo,
      to = b.direction === "undo" ? j.redo : j.history,
      restore = from.pop();
    if (!restore) throw listingError("No changes to restore");
    to.push({ rows: j.rows, mapping: j.mapping, reason: restore.reason });
    j.rows = restore.rows;
    j.mapping = restore.mapping;
    j.status = "draft";
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/autofill", async (req, res) => {
    const b = z
      .object({
        revision,
        rows: selection,
        attributes: attributes.optional(),
        templateId: z.uuid().optional(),
        sourceDraftId: z.uuid().optional(),
        emptyOnly: z.boolean(),
        confirmOverwrite: z.boolean(),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    if (!b.emptyOnly && !b.confirmOverwrite)
      throw listingError("Confirm overwrite before replacing attributes", 400);
    let values = b.attributes ?? {},
      source = "Explicit seller defaults";
    if (b.templateId) {
      const template = (await repo(res).templates()).find(
        (t) => t.id === b.templateId,
      );
      if (!template || template.marketplace !== j.marketplace)
        throw listingError("Preset unavailable for this marketplace", 400);
      values = template.attributes;
      source = "Seller-approved preset " + template.name;
    }
    if (b.sourceDraftId) {
      const draft = await listings(res).get(b.sourceDraftId);
      if (!draft || draft.data.marketplace !== j.marketplace)
        throw listingError(
          "Source draft unavailable for this marketplace",
          400,
        );
      values = draft.data.attributes;
      source = "Seller-owned draft " + draft.id + " revision " + draft.revision;
    }
    safeJson(values);
    const defs = await definitionsFor(j, listings(res));
    checkpoint(j, "Attribute autofill");
    for (const r of picked(j, b.rows)) {
      const definition = r.definitionId ? defs.get(r.definitionId) : undefined,
        properties = definition?.schema.properties as
          Record<string, unknown> | undefined;
      if (
        !properties ||
        Object.keys(values).some((k) => !Object.hasOwn(properties, k))
      )
        throw listingError(
          "Every preset attribute requires a confirmed field in the row’s schema",
          400,
        );
      for (const [k, v] of Object.entries(values)) {
        if (
          b.emptyOnly &&
          r.data.attributes[k] !== undefined &&
          r.data.attributes[k] !== null &&
          r.data.attributes[k] !== ""
        )
          continue;
        r.data.attributes[k] = structuredClone(v);
        r.provenance["attributes:/" + k] = source;
      }
      r.data = listingDataSchema.parse(r.data);
    }
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/family", async (req, res) => {
    const b = z
      .object({
        revision,
        rows: selection,
        parentSku: z.string().min(1).max(200),
        theme: z.string().min(1).max(100),
        dimensions: z.array(z.string().max(500)).min(1).max(5),
        confirm: z.literal(true),
      })
      .strict()
      .parse(req.body);
    const j = await current(req, res);
    editable(j);
    const family = picked(j, b.rows),
      parent = family.filter((r) => r.data.sku === b.parentSku);
    if (parent.length !== 1 || family.length < 2)
      throw listingError("Select one parent and at least one child", 400);
    const defs = await definitionsFor(j, listings(res));
    checkpoint(j, "Variation family");
    for (const r of family) {
      const d = r.definitionId ? defs.get(r.definitionId) : undefined,
        paths = d ? schemaDestinations(d).map((p) => p.path) : [];
      if (
        r.data.productType !== parent[0].data.productType ||
        ![
          "/parentage_level/0/value",
          "/variation_theme/0/name",
          "/child_parent_sku_relationship/0/parent_sku",
          "/child_parent_sku_relationship/0/child_relationship_type",
          ...b.dimensions,
        ].every((p) => paths.includes(p))
      )
        throw listingError(
          "Family fields must be supported by each row’s actual product-type schema",
          400,
        );
      const isParent = r === parent[0];
      r.data.creationType = isParent ? "parent" : "child";
      r.data.parentSku = isParent ? "" : b.parentSku;
      setPath(
        r.data.attributes,
        "/parentage_level/0/value",
        r.data.creationType,
      );
      setPath(r.data.attributes, "/variation_theme/0/name", b.theme);
      if (!isParent) {
        setPath(
          r.data.attributes,
          "/child_parent_sku_relationship/0/parent_sku",
          b.parentSku,
        );
        setPath(
          r.data.attributes,
          "/child_parent_sku_relationship/0/child_relationship_type",
          "variation",
        );
      } else delete r.data.attributes.child_parent_sku_relationship;
      r.variationDimensions = b.dimensions;
      r.provenance.family = "Explicit seller-confirmed family mapping";
    }
    validateBulk(j, defs);
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/validate", async (req, res) => {
    z.object({ revision }).strict().parse(req.body);
    const j = await current(req, res);
    editable(j);
    j.status = "queued";
    j.validationCursor = 0;
    j.task = "validate";
    j.attempts = 0;
    j.error = null;
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/run", async (req, res) => {
    z.object({ revision }).strict().parse(req.body);
    const j = await current(req, res);
    res.json(summary(await runBulkJob(repo(res), j.id, listingFile)));
  });
  router.post("/:id/cancel", async (req, res) => {
    z.object({ revision }).strict().parse(req.body);
    const j = await current(req, res);
    if (
      j.feedId ||
      j.report?.stage === "submit_intent" ||
      j.status === "requires_reconciliation"
    )
      throw listingError("Submitted or uncertain jobs require reconciliation");
    j.status = "cancelled";
    j.task = null;
    j.leaseToken = null;
    j.leaseUntil = null;
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/resume", async (req, res) => {
    z.object({ revision }).strict().parse(req.body);
    const j = await current(req, res);
    if (j.feedId) {
      j.status = "queued";
      j.task = "poll";
    } else if (j.requestId) {
      if (
        j.report?.stage === "submit_intent" ||
        j.status === "requires_reconciliation"
      )
        throw listingError("Uncertain submission cannot be resumed");
      j.requestId = null;
      j.sellerId = null;
      j.status = "draft";
      j.task = null;
      j.attempts = 0;
      j.error = null;
    } else {
      j.status = "queued";
      j.task = "validate";
      j.validationCursor = 0;
      j.attempts = 0;
    }
    res.json(summary(await repo(res).save(j, j.revision)));
  });
  router.post("/:id/submit", async (req, res) => {
    const b = z
      .object({
        revision,
        requestId: z.uuid(),
        confirm: z.literal("SUBMIT NEW SKUS"),
      })
      .strict()
      .parse(req.body);
    let j = await repo(res).get(z.uuid().parse(req.params.id));
    if (j.requestId === b.requestId) return res.json(summary(j));
    if (j.revision !== b.revision) throw listingError("Bulk job changed");
    editable(j);
    j.requestId = b.requestId;
    j.task = "submit";
    j.attempts = 0;
    j.status =
      repo(res).identity &&
      process.env.AMAZON_AUTHORIZATION_VERIFIED === "true" &&
      process.env.AMAZON_LISTINGS_WRITE_ENABLED === "true"
        ? "queued"
        : "waiting_authorization";
    const defs = await definitionsFor(j, listings(res)),
      sellers = new Set([...defs.values()].map((d) => d.sellerId));
    if (sellers.size !== 1 || j.rows.some((r) => !r.definitionId))
      throw listingError(
        "All rows require current definitions for the same authorized seller",
      );
    j.sellerId = [...sellers][0];
    validateBulk(j, defs);
    generateFeed(j, j.sellerId);
    j = await repo(res).save(j, j.revision);
    res.json(summary(j));
  });
  router.post("/:id/retry-failed", async (req, res) => {
    z.object({ revision }).strict().parse(req.body);
    const j = await current(req, res);
    if (!["partially_completed", "failed"].includes(j.status) || !j.feedId)
      throw listingError(
        "Only a reconciled processing report allows failed-item retry",
      );
    const rows = j.rows.filter((r) => r.status === "failed");
    if (
      !rows.length ||
      rows.some((r) => ["parent", "child"].includes(r.data.creationType))
    )
      throw listingError(
        "Failed families require manual family review before a new submission",
      );
    const copy = newBulkJob(
      "Retry " + j.filename,
      j.marketplace,
      j.columns,
      rows.map((r) => ({ ...r, status: "draft", issues: [] })),
    );
    copy.mapping = j.mapping;
    res.status(201).json(summary(await repo(res).save(copy, 0)));
  });
  router.get("/:id/export", async (req, res) => {
    const j = await repo(res).get(z.uuid().parse(req.params.id)),
      kind = z
        .enum(["csv", "json", "errors", "feed", "validated"])
        .parse(req.query.kind);
    let result: string,
      type = "text/csv";
    if (kind === "feed") {
      validateBulk(j, await definitionsFor(j, listings(res)));
      const protect = await bulkProtectionCheck(
        repo(res).identity ?? undefined,
        j.rows.map((r) => ({
          id: j.id,
          revision: j.revision,
          updatedAt: j.updatedAt,
          data: r.data,
        })),
      );
      for (const r of j.rows)
        protect({
          id: j.id,
          revision: j.revision,
          updatedAt: j.updatedAt,
          data: r.data,
        });
      const defs = await definitionsFor(j, listings(res)),
        sellers = new Set([...defs.values()].map((d) => d.sellerId));
      if (sellers.size !== 1)
        throw listingError("A verified seller identity is required for a feed");
      result = JSON.stringify(generateFeed(j, [...sellers][0]), null, 2);
      type = "application/json";
    } else if (kind === "validated") {
      validateBulk(j, await definitionsFor(j, listings(res)));
      const protection = await bulkProtectionCheck(
        repo(res).identity ?? undefined,
        j.rows.map((r) => ({
          id: j.id,
          revision: j.revision,
          updatedAt: j.updatedAt,
          data: r.data,
        })),
      );
      for (const r of j.rows)
        protection({
          id: j.id,
          revision: j.revision,
          updatedAt: j.updatedAt,
          data: r.data,
        });
      result = csvExport([
        [
          "Row",
          "SKU",
          "Product Name",
          "Product Type",
          "Role",
          "Parent SKU",
          "Attributes JSON",
        ],
        ...j.rows
          .filter((r) => r.status === "valid")
          .map((r) => [
            r.row,
            r.data.sku,
            r.data.name,
            r.data.productType,
            r.data.creationType,
            r.data.parentSku,
            JSON.stringify(r.data.attributes),
          ]),
      ]);
    } else if (kind === "json") {
      result = JSON.stringify(
        j.rows.map((r) => r.data),
        null,
        2,
      );
      type = "application/json";
    } else if (kind === "errors")
      result = csvExport([
        ["Row", "SKU", "Field", "Code", "Reason"],
        ...j.rows.flatMap((r) =>
          r.issues.map((i) => [r.row, r.data.sku, i.path, i.code, i.message]),
        ),
      ]);
    else
      result = csvExport([
        [
          "SKU",
          "Product Name",
          "Product Type",
          "Creation Type",
          "ASIN",
          "Parent SKU",
          "Attributes JSON",
        ],
        ...j.rows.map((r) => [
          r.data.sku,
          r.data.name,
          r.data.productType,
          r.data.creationType,
          r.data.asin,
          r.data.parentSku,
          JSON.stringify(r.data.attributes),
        ]),
      ]);
    res
      .set(
        "Content-Disposition",
        `attachment; filename="bulk-${kind}.${type === "application/json" ? "json" : "csv"}"`,
      )
      .type(type)
      .send(result);
  });
  router.post("/:id/to-draft", async (req, res) => {
    const b = z
      .object({ revision, row: z.number().int() })
      .strict()
      .parse(req.body);
    const j = await current(req, res),
      r = j.rows.find((r) => r.row === b.row);
    if (!r) throw listingError("Row unavailable", 404);
    res.json(await listings(res).save(null, 0, r.data, r.definitionId));
  });
  return router;
}
