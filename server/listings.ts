import { checkListingProtection } from "./listing-protection";
import { ListingMedia } from "./listing-media";
import { AiEngine } from "./ai-engine";
import { productFacts } from "../src/domain/research";
import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  authenticate,
  requireWriter,
  serviceClient,
  type Identity,
} from "./supabase";
import { sameOrigin } from "./sessions";
import { clientFor } from "./sync";
import { listingDataSchema, validateListing } from "./listing-domain";
import {
  ListingRepository,
  ListingFileStore,
  listingError,
} from "./listing-repository";
import {
  fetchProductDefinition,
  previewListing,
  publishNewListing,
  readListing,
} from "./listing-provider";
import type { ListingDraft } from "../src/domain/listing-types";
const revisionBody = z.object({ revision: z.number().int().min(1) }).strict();
const saveBody = z
  .object({
    data: listingDataSchema,
    definitionId: z.uuid().nullable().default(null),
    revision: z.number().int().min(0),
  })
  .strict();
const uuid = (value: unknown) => z.uuid().parse(value);
export function createListingRouter(file: string) {
  const router = express.Router(),
    local = new ListingFileStore(file);
  router.use(sameOrigin);
  router.use(async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      if (process.env.APP_MODE === "live") {
        const identity = await authenticate(req, res);
        res.locals.identity = identity;
        if (req.method !== "GET") requireWriter(identity);
      } else if (
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress ?? "",
        )
      )
        throw listingError("Local listing drafts are loopback-only", 403);
      res.locals.repository = new ListingRepository(
        res.locals.identity ?? null,
        local,
      );
      next();
    } catch (error) {
      next(error);
    }
  });
  const repo = (res: express.Response) =>
    res.locals.repository as ListingRepository;
  const identity = (res: express.Response) =>
    res.locals.identity as Identity | undefined;
  const media = (res: express.Response) =>
    new ListingMedia(identity(res) ?? null, file + ".media");
  router.post("/media-cleanup", async (req, res) => {
    z.object({
      confirm: z.literal("REMOVE UNREFERENCED IMAGES OLDER THAN 48 HOURS"),
    })
      .strict()
      .parse(req.body);
    res.json(await media(res).cleanup());
  });
  router.post(
    "/draft-assist",
    express.json({ limit: "512kb" }),
    async (req, res) => {
      const b = z
        .object({
          requestId: z.uuid(),
          consent: z.literal(true),
          task: z.enum(["listing_copy", "vision"]),
          facts: productFacts,
          images: z.array(z.string().max(180000)).max(2).default([]),
        })
        .strict()
        .parse(req.body);
      const id = identity(res);
      if (!id)
        throw listingError(
          "AI is disabled in fixture mode. Manual listing creation remains available.",
          409,
        );
      res.json({
        ...(await new AiEngine().execute(
          id.userId,
          id.tenantId,
          b.requestId,
          b.task,
          b.facts,
          b.images,
          undefined,
          { stateless: true },
        )),
        reviewRequired: true,
        persistedDraft: false,
      });
    },
  );
  router.get("/media/:hash", async (req, res) => {
    const r = await media(res).read(String(req.params.hash));
    res
      .set({
        "Content-Type": r.meta.type,
        "Content-Length": String(r.bytes.length),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      })
      .send(r.bytes);
  });
  router.put(
    "/:id/media/:hash",
    express.raw({ type: "application/octet-stream", limit: "5mb" }),
    async (req, res) => {
      const d = await get(res, req.params.id);
      if (
        d.revision !== z.coerce.number().int().parse(req.query.revision) ||
        req.headers["x-confirm-image-upload"] !== "SAVE DRAFT IMAGE"
      )
        throw listingError(
          "Save the current draft and confirm image upload",
          409,
        );
      if (!Buffer.isBuffer(req.body))
        throw listingError("Upload image bytes", 400);
      res.json(await media(res).put(req.body, String(req.params.hash)));
    },
  );
  async function get(res: express.Response, id: unknown) {
    const draft = await repo(res).get(uuid(id));
    if (!draft) throw listingError("Listing draft unavailable", 404);
    return draft;
  }
  async function connection(res: express.Response) {
    const id = identity(res);
    if (!id) return null;
    const result = await serviceClient().rpc("read_credential", {
      p_tenant: id.tenantId,
      p_provider: "sp",
    });
    if (result.error)
      throw listingError("Amazon connection metadata unavailable", 503);
    const row = result.data?.[0];
    return row
      ? {
          sellerId: String(row.seller_id ?? ""),
          marketplace: String(row.marketplace),
        }
      : null;
  }
  async function provider(res: express.Response, d: ListingDraft) {
    if (!identity(res) || process.env.AMAZON_AUTHORIZATION_VERIFIED !== "true")
      throw listingError(
        "Amazon developer authorization is not verified. Drafts can be saved; live Amazon operations are unavailable.",
        423,
      );
    const c = await connection(res);
    if (!c?.sellerId || c.marketplace !== d.data.marketplace)
      throw listingError(
        "Connect a seller authorized for this marketplace first.",
        409,
      );
    const result = await clientFor(identity(res)!.tenantId, "sp");
    return { client: result.client, seller: c.sellerId };
  }
  const protect = (res: express.Response, d: ListingDraft) =>
    checkListingProtection(identity(res), d);
  async function current(req: express.Request, res: express.Response) {
    const d = await get(res, req.params.id);
    const { revision } = revisionBody.parse(req.body);
    if (d.revision !== revision || d.data.archived)
      throw listingError("Listing draft changed or is archived. Reload first.");
    return d;
  }
  const remoteLimit = rateLimit({
    windowMs: 60000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({
        error: "Too many Amazon listing requests. Wait one minute.",
        retryAfter: 60,
      }),
  });
  router.get("/config", async (_req, res) => {
    const c = await connection(res);
    res.json({
      mode: identity(res) ? "live" : "fixture",
      canWrite:
        !identity(res) || ["owner", "admin"].includes(identity(res)!.role),
      connection: c,
      authorizationVerified:
        process.env.AMAZON_AUTHORIZATION_VERIFIED === "true",
      publishingEnabled:
        Boolean(identity(res)) &&
        process.env.AMAZON_LISTINGS_WRITE_ENABLED === "true" &&
        process.env.AMAZON_AUTHORIZATION_VERIFIED === "true",
      autopilotEnabled: false,
    });
  });
  router.get("/", async (req, res) => {
    const input = z
      .object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(25),
        q: z.string().max(100).default(""),
        archived: z.enum(["true", "false"]).default("false"),
      })
      .strict()
      .parse(req.query);
    res.json({
      ...(await repo(res).list(
        input.page,
        input.limit,
        input.q,
        input.archived === "true",
      )),
      page: input.page,
      limit: input.limit,
    });
  });
  router.post("/", async (req, res) => {
    const input = saveBody.parse(req.body);
    for (const hash of input.data.imageAssets ?? [])
      if (!(await media(res).info(hash)))
        throw listingError("Image is unavailable in this workspace", 400);
    if (input.revision !== 0)
      throw listingError("New drafts start at revision zero", 400);
    res
      .status(201)
      .json(await repo(res).save(null, 0, input.data, input.definitionId));
  });
  router.get("/:id", async (req, res) => {
    const d = await get(res, req.params.id);
    const r = repo(res);
    const [definition, revisions, submissions] = await Promise.all([
      d.definitionId ? r.definition(d.definitionId) : undefined,
      r.revisions(d.id),
      r.submissions(d.id),
    ]);
    res.json({
      draft: d,
      definition: definition ?? null,
      revisions,
      submissions,
    });
  });
  router.patch("/:id", async (req, res) => {
    const d = await get(res, req.params.id),
      input = saveBody.parse(req.body);
    for (const hash of input.data.imageAssets ?? [])
      if (!(await media(res).info(hash)))
        throw listingError("Image is unavailable in this workspace", 400);
    res.json(
      await repo(res).save(
        d.id,
        input.revision,
        input.data,
        input.definitionId,
      ),
    );
  });
  router.post("/:id/duplicate", async (req, res) => {
    const d = await current(req, res);
    res.status(201).json(
      await repo(res).save(
        null,
        0,
        {
          ...d.data,
          name: (d.data.name + " — copy").slice(0, 200),
          sku: "",
          archived: false,
        },
        d.definitionId ?? null,
      ),
    );
  });
  router.post("/:id/validate", async (req, res) => {
    const d = await current(req, res),
      definition = d.definitionId
        ? await repo(res).definition(d.definitionId)
        : undefined;
    res.json(validateListing(d, definition));
  });
  router.post("/:id/definition", remoteLimit, async (req, res) => {
    const d = await current(req, res);
    if (!d.data.productType)
      throw listingError("Enter the product type first.", 400);
    const p = await provider(res, d);
    const definition = await fetchProductDefinition(
      p.client,
      p.seller,
      d.data.marketplace,
      d.data.productType,
      d.data.creationType === "offer" ? "LISTING_OFFER" : "LISTING",
    );
    await repo(res).addDefinition(definition);
    const saved = await repo(res).save(d.id, d.revision, d.data, definition.id);
    res.json({ draft: saved, definition });
  });
  router.post("/:id/import", remoteLimit, async (req, res) => {
    const d = await current(req, res);
    if (!d.data.sku)
      throw listingError("Enter the seller-owned SKU first.", 400);
    const p = await provider(res, d),
      remote = await readListing(p.client, p.seller, d);
    const summary = remote.summaries.find(
      (s) =>
        s.marketplaceId ===
        (d.data.marketplace === "IN" ? "A21TJRUUN4KGV" : "ATVPDKIKX0DER"),
    );
    if (!remote.attributes || !summary)
      throw listingError(
        "Amazon did not return the selected seller-owned listing attributes.",
        502,
      );
    const input = listingDataSchema.parse({
      ...d.data,
      creationType: "import",
      productType: String(summary.productType ?? d.data.productType),
      asin: String(summary.asin ?? d.data.asin),
      attributes: remote.attributes,
      notes: (
        d.data.notes +
        "\nImported from the authorized seller listing at " +
        new Date().toISOString()
      ).slice(-10000),
    });
    res.json(await repo(res).save(d.id, d.revision, input, null));
  });
  async function validated(res: express.Response, d: ListingDraft) {
    // Only locally validated, seller-scoped snapshots can reach Amazon.
    const def = d.definitionId
      ? await repo(res).definition(d.definitionId)
      : undefined;
    const validation = validateListing(d, def);
    if (!validation.ready)
      throw listingError(
        "Resolve the local validation issues and retrieve a current Amazon definition before this action.",
        422,
      );
    const p = await provider(res, d);
    if (p.seller !== def?.sellerId)
      throw listingError(
        "Definition belongs to a different seller. Refresh it.",
      );
    await protect(res, d);
    return p;
  }
  router.post("/:id/preview", remoteLimit, async (req, res) => {
    const d = await current(req, res),
      p = await validated(res, d);
    res.json({
      source: "Amazon validation preview",
      persistedToAmazon: false,
      result: await previewListing(p.client, p.seller, d),
    });
  });
  router.post("/:id/publish", remoteLimit, async (req, res) => {
    if ((await get(res, req.params.id)).data.imageAssets?.length)
      throw listingError(
        "Private listing images are not public Amazon image URLs. A separately reviewed publication workflow is required.",
        423,
      );
    const input = z
      .object({
        revision: z.number().int().min(1),
        requestId: z.uuid(),
        confirmSku: z.string().min(1),
      })
      .strict()
      .parse(req.body);
    if (process.env.AMAZON_LISTINGS_WRITE_ENABLED !== "true" || !identity(res))
      throw listingError(
        "Live listing publishing is disabled. An independently verified Amazon connection and explicit enablement are required.",
        423,
      );
    const d = await get(res, req.params.id);
    if (
      d.revision !== input.revision ||
      d.data.archived ||
      input.confirmSku !== d.data.sku
    )
      throw listingError(
        "Confirm the current SKU and revision before publishing.",
      );
    const r = repo(res),
      p = await validated(res, d),
      intent = await r.recordSubmission(d, input.requestId, "intent", {
        sellerId: p.seller,
        marketplace: d.data.marketplace,
        sku: d.data.sku,
      });
    if (intent.replayed)
      return res.status(202).json({
        submission: intent.item,
        replayed: true,
        message:
          "Existing request retained; no additional Amazon write was sent. Refresh its observed status.",
      });
    try {
      const latest = await get(res, d.id);
      if (latest.revision !== d.revision)
        throw listingError("Draft changed after approval.");
      await protect(res, latest);
      const preview = await previewListing(p.client, p.seller, latest);
      if (
        !["VALID", "ACCEPTED"].includes(preview.status) ||
        preview.issues.some((i) => i.severity === "ERROR")
      )
        throw listingError(
          "Amazon validation preview reported errors. Resolve them before publishing.",
          422,
        );
      const result = await publishNewListing(p.client, p.seller, latest);
      const status =
        result.status === "ACCEPTED"
          ? "accepted"
          : result.status === "INVALID"
            ? "rejected"
            : "uncertain";
      const saved = await r.recordSubmission(
        d,
        input.requestId,
        status,
        result,
      );
      res.status(202).json({
        submission: saved.item,
        message:
          "Submission response recorded. Acceptance does not mean the listing is live.",
      });
    } catch (error) {
      await r.recordSubmission(
        d,
        input.requestId,
        [409, 422, 403].includes((error as { status?: number }).status ?? 0)
          ? "rejected"
          : "uncertain",
        {
          message:
            "Provider outcome needs review. No automatic resubmission will occur.",
        },
      );
      throw listingError(
        "The submission needs reconciliation. Check its status before any new request.",
        502,
      );
    }
  });
  router.post("/:id/status", remoteLimit, async (req, res) => {
    const { submissionId } = z
      .object({ submissionId: z.uuid() })
      .strict()
      .parse(req.body);
    const d = await get(res, req.params.id),
      r = repo(res);
    const record = (await r.submissions(d.id)).find(
      (s) => s.id === submissionId,
    );
    if (!record) throw listingError("Submission unavailable", 404);
    const snapshot = await r.revision(d.id, record.revision);
    if (!snapshot) throw listingError("Submitted revision unavailable", 404);
    const submitted = { ...d, revision: record.revision, data: snapshot.data };
    const p = await provider(res, submitted);
    if (record.result.sellerId !== p.seller)
      throw listingError(
        "This submission belongs to a different seller connection.",
        409,
      );
    const result = await readListing(p.client, p.seller, submitted);
    const saved = await r.recordSubmission(
      submitted,
      record.id,
      "observed",
      result,
    );
    res.json({
      submission: saved.item,
      message:
        "Observed Amazon listing status; review summaries and issues. No live status is inferred.",
    });
  });
  return router;
}
