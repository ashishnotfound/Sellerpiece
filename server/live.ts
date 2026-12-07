import express from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { encodeRecordCursor, recordCursorColumns, recordCursorFilter, recordKinds } from "./records-pagination";
import { frontendReadRouter, sendFrontendError } from "./frontend-read";
import {
  authenticate,
  loadLiveWorkspace,
  loadFinancialWorkspace,
  requireWriter,
  serviceClient,
  audit,
  type Identity,
} from "./supabase";
import {
  expenseSchema,
  productPatch,
  preferencesSchema,
  purchaseSchema,
  cashSchema,
  settlementSchema,
  receiptSchema,
  reportSchema,
} from "./validation";
import { marketplaces, lwaToken } from "./amazon";
import { encryptToken, hashState } from "./crypto";
import { startSync, clientFor } from "./sync";
import { readCompetitorOffers } from "./amazon-automation";
import { privateAmazonRouter } from "./amazon-private-routes";
import { sameOrigin } from "./sessions";
import { automationActionSchema } from "./automation-validation";
import { executeAutomation } from "./automation-engine";
import { listingBinding } from "../src/domain/repricer-integrity";
import { importSchema } from "./import-validation";
import { analytics } from "../src/domain/finance";
import { saveListingEdit, type Rpc } from "./automation-v3-repository";
import {
  prepareOperation,
  resumeOperation,
  emergencyStopOperation,
  type Operation,
} from "./automation-v325-operations";
import { normalizedActive } from "./automation-authority";
import { reprice } from "../src/domain/repricer";
import { recommendationSubmission } from "./recommendation-jobs";
import { reviewJobResults, regenerateJobResult } from "./recommendation-review";
import {
  diagnosticCategory,
  recordJobDiagnostic,
  jobDiagnostics,
} from "./recommendation-diagnostics";
import {
  saveNormalizedAction,
  normalizedActionRequest,
  type DecisionContext,
} from "./automation-v3-actions";
function automationRpc(): Rpc {
  return async <T>(name: string, args: Record<string, unknown>) => {
    const result = await serviceClient().rpc(name, args);
    if (result.error)
      throw Object.assign(new Error(result.error.message), {
        status: /access denied/i.test(result.error.message)
          ? 403
          : /changed|unavailable|capacity|intent|cancelled|expired/i.test(
                result.error.message,
              )
            ? 409
            : 500,
      });
    return result.data as T;
  };
}
export const liveRouter = express.Router();
function jobRpc(id: Identity): Rpc {
  const rpc = automationRpc();
  return async <T>(name: string, args: Record<string, unknown>) => {
    const start = performance.now();
    try {
      const result = await rpc<T>(name, args);
      recordJobDiagnostic(id.tenantId, undefined, performance.now() - start);
      return result;
    } catch (error) {
      const category = diagnosticCategory(error);
      recordJobDiagnostic(id.tenantId, category, performance.now() - start);
      console.warn(
        JSON.stringify({
          event: "recommendation_request_rejected",
          entryPoint: "authenticated_api",
          correlationId: randomUUID(),
          tenantId: id.tenantId,
          category,
        }),
      );
      throw Object.assign(
        new Error("Recommendation request rejected (" + category + ")"),
        {
          status:
            category === "authorization"
              ? 403
              : category === "infrastructure"
                ? 503
                : category === "invalid_request"
                  ? (error as { status?: number }).status === 409
                    ? 409
                    : 400
                  : 409,
        },
      );
    }
  };
}
liveRouter.use((req, res, next) => {
  if (process.env.APP_MODE !== "live" && /^\/frontend\/v1(?:\/|$)/.test(req.path))
    return sendFrontendError(res, { status: 404 });
  if (process.env.APP_MODE !== "live")
    return res.status(404).json({ error: "Live mode is disabled" });
  next();
});
liveRouter.get("/amazon/callback", async (req, res) => {
  const state = z.string().min(32).max(200).parse(req.query.state);
  const server = serviceClient();
  const { data, error } = await server.rpc("consume_oauth_state", {
    p_hash: hashState(state),
  });
  if (error) throw error;
  const record = data?.[0];
  if (!record)
    return res
      .status(400)
      .send(
        "Authorization state expired or already used. Start again from Connections.",
      );
  const membership = await server
    .from("memberships")
    .select("role")
    .eq("tenant_id", record.tenant_id)
    .eq("user_id", record.user_id)
    .maybeSingle();
  if (
    membership.error ||
    !membership.data ||
    !["owner", "admin"].includes(membership.data.role)
  )
    return res
      .status(403)
      .send("Workspace access changed. Authorization was not saved.");
  if (req.query.error)
    return res
      .status(400)
      .send(
        "Amazon authorization was declined. You can return to Connections.",
      );
  const code = z
    .string()
    .min(1)
    .parse(
      record.provider === "sp" ? req.query.spapi_oauth_code : req.query.code,
    );
  const credentials = await lwaToken(record.provider, {
    code,
    redirectUri: process.env.AMAZON_REDIRECT_URI!,
  });
  if (!credentials.refresh_token)
    throw new Error("Amazon did not issue a refresh token");
  const stored = await server.rpc("store_credential", {
    p_tenant: record.tenant_id,
    p_provider: record.provider,
    p_token: encryptToken(
      credentials.refresh_token,
      process.env.TOKEN_ENCRYPTION_KEY ?? "",
    ),
    p_seller:
      typeof req.query.selling_partner_id === "string"
        ? req.query.selling_partner_id
        : null,
    p_region: record.region,
    p_marketplace: record.marketplace,
  });
  if (stored.error) throw stored.error;
  res.redirect((process.env.APP_URL ?? "http://127.0.0.1:5173") + "/#Settings");
});
liveRouter.use(sameOrigin);
liveRouter.use(async (req, res, next) => {
  try {
    res.locals.identity = await authenticate(req, res);
    if (
      req.get("X-Expected-Actor") &&
      req.get("X-Expected-Actor") !== res.locals.identity.userId
    )
      throw Object.assign(
        new Error("Signed-in account changed; reload before continuing"),
        { status: 409 },
      );
    next();
  } catch (error) {
    next(error);
  }
});
liveRouter.use("/frontend/v1", frontendReadRouter);
liveRouter.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!/^\/frontend\/v1(?:\/|$)/.test(req.path)) return next(error);
  return sendFrontendError(res, error);
});
const identity = (res: express.Response) => res.locals.identity as Identity;
const periodSchema = z
  .object({ start: z.iso.date(), end: z.iso.date() })
  .refine(
    (p) =>
      p.start <= p.end &&
      (Date.parse(p.end) - Date.parse(p.start)) / 86400000 <= 366,
    { message: "Select a period of at most 366 days" },
  );
liveRouter.get("/workspace", async (req, res) => {
  const period =
    req.query.start || req.query.end
      ? periodSchema.parse(req.query)
      : undefined;
  res
    .set("Cache-Control", "no-store")
    .json(await loadLiveWorkspace(identity(res), period));
});
liveRouter.get("/records/:kind", async (req, res) => {
  const kind = z.enum(recordKinds).parse(req.params.kind);
  const query = z
    .object({
      page: z.coerce.number().int().min(1).max(1000000).optional(),
      cursor: z.string().max(8_192).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      start: z.iso.date().optional(),
      end: z.iso.date().optional(),
      marketplace: z.enum(["IN", "US"]).optional(),
    })
    .strict()
    .refine((query) => query.page === undefined || query.cursor === undefined, {
      message: "Use cursor or page, not both",
    })
    .parse(req.query);
  const id = identity(res);
  const cursorMode = query.cursor !== undefined;
  let read = id.client
    .from(kind)
    .select("*", cursorMode ? undefined : { count: "exact" })
    .eq("tenant_id", id.tenantId);
  if (query.marketplace && kind !== "campaigns")
    read = read.eq("marketplace", query.marketplace);
  const date =
    kind === "orders"
      ? "order_date"
      : kind === "financial_events"
        ? "event_date"
        : null;
  if (date && query.start) read = read.gte(date, query.start);
  if (date && query.end) read = read.lte(date, query.end);
  if (cursorMode) {
    const columns = recordCursorColumns(kind);
    const scope = JSON.stringify([id.tenantId, kind, query.marketplace, query.start, query.end]);
    for (const column of columns) read = read.order(column);
    if (query.cursor) read = read.or(recordCursorFilter(query.cursor, scope, columns));
    const result = await read.limit(query.limit + 1);
    if (result.error) throw result.error;
    const rows = result.data.slice(0, query.limit);
    return res.json({
      rows,
      limit: query.limit,
      nextCursor: result.data.length > query.limit
        ? encodeRecordCursor(scope, columns, rows[rows.length - 1])
        : null,
    });
  }
  read = read.order("id");
  if (kind === "orders" || kind === "financial_events") read = read.order("marketplace");
  if (kind === "financial_events") read = read.order("source");
  const page = query.page ?? 1;
  const result = await read.range((page - 1) * query.limit, page * query.limit - 1);
  if (result.error) throw result.error;
  res.json({
    rows: result.data,
    count: result.count,
    page,
    limit: query.limit,
  });
});
liveRouter.get("/analytics/summary", async (req, res) => {
  const input = z
    .object({
      start: z.iso.date(),
      end: z.iso.date(),
      currency: z.enum(["INR", "USD"]),
      marketplace: z.enum(["IN", "US", "all"]).default("all"),
    })
    .strict()
    .parse(req.query);
  periodSchema.parse({ start: input.start, end: input.end });
  const workspace = await loadFinancialWorkspace(identity(res), input);
  const { products, events, orders, ...summary } = analytics(workspace, {
    ...input,
    search: "",
  });
  res.json({
    ...summary,
    productCount: products.length,
    eventCount: events.length,
    orderRows: orders.length,
  });
});
liveRouter.use((req, res, next) => {
  if (req.method !== "GET") requireWriter(identity(res));
  next();
});
liveRouter.post("/imports", async (req, res) => {
  const id = identity(res),
    records = importSchema.parse(req.body);
  const { error } = await serviceClient().rpc("import_seller_records", {
    p_actor: id.userId,
    p_tenant: id.tenantId,
    p_records: records,
  });
  if (error)
    throw Object.assign(
      new Error(
        "Import rejected. Check product references and marketplace values; no records were saved.",
      ),
      { status: 400 },
    );
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.post("/report-exports", async (req, res) => {
  const id = identity(res);
  const { kind, filter } = reportSchema
    .pick({ kind: true, filter: true })
    .parse(req.body);
  const result = await serviceClient().from("report_exports").insert({
    tenant_id: id.tenantId,
    actor_id: id.userId,
    kind,
    status: "requested",
    filter,
  });
  if (result.error) throw result.error;
  res.status(201).json({ recorded: true });
});
liveRouter.patch("/products/:id", async (req, res) => {
  const id = identity(res),
    patch = productPatch.parse(req.body);
  const { data, error } = await id.client
    .from("products")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id)
    .single();
  if (error || !data)
    return res.status(404).json({ error: "Product unavailable" });
  const { effectiveDate, ...values } = patch;
  const result = await serviceClient().rpc("store_product_configuration", {
    p_tenant: id.tenantId,
    p_id: req.params.id,
    p_patch: values,
    p_effective: effectiveDate ?? new Date().toISOString().slice(0, 10),
    p_actor: id.userId,
  });
  if (result.error) throw result.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.get("/automation/v3/details", async (req, res) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  const raw = z
    .object({ ids: z.string().max(16000) })
    .strict()
    .parse(req.query);
  let values: unknown;
  try {
    values = JSON.parse(raw.ids);
  } catch {
    return res.status(400).json({ error: "Invalid listing selection" });
  }
  const ids = z
    .array(z.string().min(1).max(200))
    .min(1)
    .max(100)
    .refine((a) => new Set(a).size === a.length)
    .parse(values);
  const id = identity(res);
  res.set("Cache-Control", "no-store").json(
    await automationRpc()("automation_v3_details", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_products: ids,
    }),
  );
});
liveRouter.get("/automation/v3/listings/:id", async (req, res) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  const id = identity(res),
    productId = z.string().min(1).max(200).parse(req.params.id);
  const context = await automationRpc()<DecisionContext>(
    "automation_v3_decision_context",
    {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_products: [productId],
      p_now: new Date().toISOString(),
    },
  );
  res.set("Cache-Control", "no-store").json({
    generation: context.generation,
    product: context.workspace.products[0],
    decision: reprice(
      context.workspace,
      context.workspace.products[0],
      new Date().toISOString(),
    ),
  });
});
liveRouter.get("/automation/v3/history", async (req, res) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  const query = z
    .object({
      kind: z.enum([
        "executions",
        "proposals",
        "observations",
        "modelHistory",
        "approvals",
      ]),
      entity: z.string().min(1).max(200).optional(),
      before: z
        .string()
        .regex(/^[1-9]\d{0,18}$/)
        .optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    })
    .strict()
    .parse(req.query);
  const id = identity(res);
  const result = await serviceClient().rpc("automation_v3_page", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_kind: query.kind,
    p_entity: query.entity ?? null,
    p_before: query.before ?? null,
    p_limit: query.limit,
  });
  if (result.error)
    throw Object.assign(new Error("History could not be loaded"), {
      status: 503,
    });
  res.set("Cache-Control", "no-store").json(result.data);
});
liveRouter.use("/automation/v3/jobs", (_req, res, next) => {
  if (
    process.env.SELLERPIECE_R3_ENABLED !== "true" ||
    process.env.SELLERPIECE_R33_ENABLED !== "true"
  )
    return res
      .status(404)
      .json({ error: "Background recommendations are not enabled" });
  res.set("Cache-Control", "no-store");
  next();
});
liveRouter.get("/automation/v3/jobs", async (req, res) => {
  z.object({}).strict().parse(req.query);
  const id = identity(res);
  res.json(
    await jobRpc(id)("recommendation_job_status", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_id: null,
    }),
  );
});
liveRouter.get("/automation/v3/jobs/operations", async (req, res) => {
  z.object({}).strict().parse(req.query);
  const id = identity(res);
  res.json({
    durable: await jobRpc(id)("recommendation_job_operations", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
    }),
    processLocal: jobDiagnostics(id.tenantId),
  });
});
liveRouter.post("/automation/v3/jobs/maintenance", async (req, res) => {
  z.object({}).strict().parse(req.body);
  const id = identity(res);
  res.json({
    archived: await jobRpc(id)("recommendation_job_prune", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
    }),
  });
});
liveRouter.post("/automation/v3/jobs", async (req, res) => {
  const id = identity(res),
    input = recommendationSubmission.parse(req.body);
  res.status(201).json(
    await jobRpc(id)("recommendation_job_submit", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_key: input.key,
      p_products: input.productIds,
      p_semantics: input.semantics,
    }),
  );
});
liveRouter.get("/automation/v3/jobs/:id", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id);
  res.json(
    await jobRpc(id)("recommendation_job_status", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_id: job,
    }),
  );
});
liveRouter.get("/automation/v3/jobs/:id/results", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id),
    q = z
      .object({
        checkpoint: z.coerce.number().int().min(0).max(7499).default(0),
      })
      .strict()
      .parse(req.query);
  res.json(
    await jobRpc(id)("recommendation_job_results", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_id: job,
      p_checkpoint: q.checkpoint,
    }),
  );
});
liveRouter.get("/automation/v3/jobs/:id/review", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id),
    q = z
      .object({
        checkpoint: z.coerce.number().int().min(0).max(7499).default(0),
      })
      .strict()
      .parse(req.query);
  res.json(
    await reviewJobResults(
      jobRpc(id),
      id.tenantId,
      id.userId,
      job,
      q.checkpoint,
    ),
  );
});
liveRouter.post("/automation/v3/jobs/:id/regenerate", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id),
    q = z
      .object({
        checkpoint: z.number().int().min(0).max(7499),
        proposalId: z.uuid(),
        eventId: z.uuid(),
      })
      .strict()
      .parse(req.body);
  res.json(
    await regenerateJobResult(
      jobRpc(id),
      id.tenantId,
      id.userId,
      job,
      q.checkpoint,
      q.proposalId,
      q.eventId,
    ),
  );
});
liveRouter.post("/automation/v3/jobs/:id/cancel", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id);
  z.object({}).strict().parse(req.body);
  res.json(
    await jobRpc(id)("recommendation_job_cancel", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_id: job,
    }),
  );
});
liveRouter.post("/automation/v3/jobs/:id/retry", async (req, res) => {
  const id = identity(res),
    job = z.uuid().parse(req.params.id),
    input = z.object({ key: z.uuid() }).strict().parse(req.body);
  res.json(
    await jobRpc(id)("recommendation_job_retry", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_id: job,
      p_key: input.key,
    }),
  );
});
liveRouter.use("/automation/v3/operations", (_req, res, next) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  res.set("Cache-Control", "no-store");
  next();
});
liveRouter.get("/automation/v3/operations", async (_req, res) => {
  const id = identity(res);
  res.json(
    await automationRpc()("automation_v325_pending", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
    }),
  );
});
liveRouter.post("/automation/v3/operations/prepare", async (req, res) => {
  const id = identity(res),
    input = z
      .object({ payload: z.unknown(), offers: z.boolean() })
      .strict()
      .parse(req.body);
  res.json(
    await prepareOperation(
      automationRpc(),
      id.tenantId,
      id.userId,
      input.payload,
      input.offers,
    ),
  );
});
liveRouter.post(
  "/automation/v3/operations/emergency-stop",
  async (req, res) => {
    const id = identity(res),
      input = z.object({ eventId: z.uuid() }).strict().parse(req.body);
    res.json(
      await emergencyStopOperation(
        automationRpc(),
        id.tenantId,
        id.userId,
        input.eventId,
      ),
    );
  },
);
liveRouter.get("/automation/v3/operations/:event", async (req, res) => {
  const id = identity(res),
    event = z.uuid().parse(req.params.event);
  res.json(
    await automationRpc()<Operation>("automation_v325_operation", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_event: event,
      p_resume: false,
    }),
  );
});
liveRouter.post("/automation/v3/operations/:event/cancel", async (req, res) => {
  const id = identity(res),
    event = z.uuid().parse(req.params.event);
  z.object({}).strict().parse(req.body);
  res.json(
    await automationRpc()<Operation>("automation_v325_cancel", {
      p_tenant: id.tenantId,
      p_actor: id.userId,
      p_event: event,
    }),
  );
});
liveRouter.post("/automation/v3/operations/:event/resume", async (req, res) => {
  const id = identity(res),
    event = z.uuid().parse(req.params.event);
  z.object({}).strict().parse(req.body);
  res.json(
    await resumeOperation(
      automationRpc(),
      id.tenantId,
      id.userId,
      event,
      (payload) => saveOfferObservation(id, payload),
    ),
  );
});
liveRouter.post("/automation/v3/actions", async (req, res) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  const id = identity(res),
    server = serviceClient();
  const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const result = await server.rpc(name, args);
    if (result.error)
      throw Object.assign(new Error(result.error.message), {
        status: /changed|unavailable|capacity|intent/i.test(
          result.error.message,
        )
          ? 409
          : 500,
      });
    return result.data as T;
  };
  res.json(
    await (
      Object.hasOwn(req.body ?? {}, "generation")
        ? saveNormalizedAction
        : saveListingEdit
    )(rpc, id.tenantId, id.userId, req.body),
  );
});
liveRouter.post("/automation/v3/offers", async (req, res) => {
  if (process.env.SELLERPIECE_R3_ENABLED !== "true")
    return res
      .status(404)
      .json({ error: "Incremental automation is not enabled" });
  res.json(await saveOfferObservation(identity(res), req.body));
});
async function saveOfferObservation(id: Identity, payload: unknown) {
  const input = normalizedActionRequest.parse(payload);
  if (
    input.action.type !== "run" ||
    input.action.module !== "repricer" ||
    input.listingVersions.length !== 1 ||
    input.action.productIds?.length !== 1 ||
    input.action.productIds[0] !== input.listingVersions[0].productId
  )
    throw Object.assign(new Error("Select exactly one listing for offers"), {
      status: 400,
    });
  const rpc = automationRpc(),
    { eventId, ...intent } = input;
  const replay = await rpc("automation_v3_replay", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_event: eventId,
    p_intent: { ...intent, operation: "observation" },
  });
  if (replay)
    return replay as import("../src/domain/automation-v3").AutomationReceipt;
  const context = await rpc<DecisionContext>("automation_v3_decision_context", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_products: [input.listingVersions[0].productId],
    p_now: new Date().toISOString(),
  });
  if (
    context.generation !== input.generation ||
    context.configVersion !== input.configVersion ||
    context.listingVersions[0]?.version !== input.listingVersions[0].version
  )
    throw Object.assign(
      new Error("Listing changed; refresh before reading offers"),
      { status: 409 },
    );
  const w = context.workspace,
    product = w.products[0];
  const { client, credential } = await clientFor(id.tenantId, "sp");
  if (
    credential.marketplace !== product.marketplace ||
    w.repricerAccount?.sellerId !== credential.seller_id ||
    w.repricerAccount?.revision !== credential.updated_at
  )
    throw Object.assign(
      new Error(
        "Seller authorization changed; reload before refreshing offers",
      ),
      { status: 409 },
    );
  const observation = await readCompetitorOffers(
    client,
    product,
    credential.seller_id!,
    new Date().toISOString(),
    listingBinding(w, product, "FBA"),
  );
  return await saveNormalizedAction(
    rpc,
    id.tenantId,
    id.userId,
    input,
    new Date().toISOString(),
    observation,
  );
}
liveRouter.post("/automation/actions", async (req, res) => {
  const id = identity(res),
    action = automationActionSchema.parse(req.body);
  if (await normalizedActive(id))
    return res
      .status(409)
      .json({ error: "Use the normalized action route for this workspace" });
  const workspace = await loadLiveWorkspace(id),
    expected = workspace.automation?.revision ?? 0;
  executeAutomation(workspace, action, id.userId);
  const result = await serviceClient().rpc("save_automation_state", {
    p_tenant: id.tenantId,
    p_expected: expected,
    p_state: workspace.automation,
    p_actor: id.userId,
  });
  if (result.error?.message.includes("changed"))
    return res.status(409).json({
      error: "Automation changed in another session; reload and try again",
    });
  if (result.error) throw result.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/automation/offers", async (req, res) => {
  const id = identity(res),
    { productId } = z
      .object({ productId: z.string().min(1).max(200) })
      .strict()
      .parse(req.body);
  if (await normalizedActive(id))
    return res.status(409).json({
      error: "Normalized offer ingestion is required for this workspace",
    });
  const w = await loadLiveWorkspace(id),
    product = w.products.find((p) => p.id === productId);
  if (!product) return res.status(404).json({ error: "Product unavailable" });
  const { client, credential } = await clientFor(id.tenantId, "sp");
  if (credential.marketplace !== product.marketplace || !credential.seller_id)
    return res.status(409).json({
      error:
        "Selected product does not match the authorized seller marketplace",
    });
  if (
    w.repricerAccount?.sellerId !== credential.seller_id ||
    w.repricerAccount?.revision !== credential.updated_at
  )
    return res.status(409).json({
      error: "Seller authorization changed; reload before refreshing offers",
    });
  const observation = await readCompetitorOffers(
    client,
    product,
    credential.seller_id,
    new Date().toISOString(),
    listingBinding(w, product, "FBA"),
  );
  const expected = w.automation?.revision ?? 0;
  const { defaultAutomation } = await import("../src/domain/automation");
  w.automation ??= defaultAutomation();
  w.automation.observations.push(observation);
  w.automation.revision++;
  const saved = await serviceClient().rpc("save_automation_state", {
    p_tenant: id.tenantId,
    p_expected: expected,
    p_state: w.automation,
    p_actor: id.userId,
  });
  if (saved.error) throw saved.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/cash-entries", async (req, res) => {
  const id = identity(res),
    { requestId, ...values } = cashSchema.parse(req.body),
    entry = { ...values, id: z.uuid().parse(requestId) };
  const result = await serviceClient()
    .from("cash_entries")
    .insert({ tenant_id: id.tenantId, id: entry.id, data: entry });
  if (result.error?.code === "23505") {
    const current = await id.client
      .from("cash_entries")
      .select("data")
      .eq("tenant_id", id.tenantId)
      .eq("id", entry.id)
      .single();
    if (current.error) throw current.error;
    if (current.data.data.deleted)
      return res
        .status(409)
        .json({ error: "Cash request was removed; create a new entry" });
    if (
      Object.entries(entry).some(
        ([key, value]) => current.data.data[key] !== value,
      )
    )
      return res
        .status(409)
        .json({ error: "Cash request already recorded with different values" });
    return res.json(await loadLiveWorkspace(id));
  }
  if (result.error) throw result.error;
  await audit(id, "cash_entry_created", entry.id);
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.post("/saved-reports", async (req, res) => {
  const id = identity(res),
    report = { ...reportSchema.parse(req.body), id: randomUUID() };
  const result = await id.client
    .from("saved_reports")
    .insert({ tenant_id: id.tenantId, id: report.id, data: report });
  if (result.error) throw result.error;
  await audit(id, "report_saved", report.id);
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.delete("/saved-reports/:id", async (req, res) => {
  const id = identity(res),
    result = await id.client
      .from("saved_reports")
      .delete()
      .eq("tenant_id", id.tenantId)
      .eq("id", req.params.id);
  if (result.error) throw result.error;
  await audit(id, "saved_report_removed", String(req.params.id));
  res.json(await loadLiveWorkspace(id));
});
liveRouter.patch("/cash-entries/:id", async (req, res) => {
  const id = identity(res),
    entry = cashSchema.parse(req.body);
  const current = await id.client
    .from("cash_entries")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id)
    .maybeSingle();
  if (current.error) throw current.error;
  if (!current.data || current.data.data.deleted)
    return res.status(404).json({ error: "Cash entry not found" });
  if (current.data.data.settlementId)
    return res.status(409).json({
      error: "Settlement receipts are final; record a cash adjustment",
    });
  const result = await serviceClient()
    .from("cash_entries")
    .update({ data: { ...entry, id: req.params.id } })
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id);
  if (result.error) throw result.error;
  await audit(id, "cash_entry_updated", String(req.params.id));
  res.json(await loadLiveWorkspace(id));
});
liveRouter.delete("/cash-entries/:id", async (req, res) => {
  const id = identity(res);
  const current = await id.client
    .from("cash_entries")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id)
    .maybeSingle();
  if (current.error) throw current.error;
  if (current.data?.data.settlementId)
    return res.status(409).json({
      error: "Settlement receipts are final; record a cash adjustment",
    });
  if (!current.data || current.data.data.deleted)
    return res.json(await loadLiveWorkspace(id));
  const result = await serviceClient()
    .from("cash_entries")
    .update({ data: { ...current.data.data, deleted: true } })
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id);
  if (result.error) throw result.error;
  await audit(id, "cash_entry_removed", String(req.params.id));
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/settlements", async (req, res) => {
  const id = identity(res),
    settlement = {
      ...settlementSchema.parse(req.body),
      id: randomUUID(),
      status: "Pending",
    };
  const result = await serviceClient().from("settlements").insert({
    tenant_id: id.tenantId,
    id: settlement.id,
    reference: settlement.reference,
    marketplace: settlement.marketplace,
    data: settlement,
  });
  if (result.error?.code === "23505")
    return res
      .status(409)
      .json({ error: "Settlement reference already exists" });
  if (result.error) throw result.error;
  await audit(id, "settlement_created", settlement.id);
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.post("/settlements/:id/receipt", async (req, res) => {
  const id = identity(res),
    receipt = receiptSchema.parse(req.body);
  const current = await id.client
    .from("settlements")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id)
    .maybeSingle();
  if (current.error) throw current.error;
  if (!current.data)
    return res.status(404).json({ error: "Settlement not found" });
  const result = await serviceClient().rpc("receive_settlement", {
    p_tenant: id.tenantId,
    p_id: req.params.id,
    p_date: receipt.date,
    p_amount: receipt.amount,
    p_actor: id.userId,
  });
  if (result.error?.message.includes("already recorded"))
    return res
      .status(409)
      .json({ error: "Receipt already recorded with different values" });
  if (result.error) throw result.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/expenses", async (req, res) => {
  const id = identity(res),
    expense = { ...expenseSchema.parse(req.body), id: randomUUID() };
  if ((expense.currency === "INR") !== (expense.marketplace === "IN"))
    return res
      .status(400)
      .json({ error: "Currency does not match marketplace" });
  if (expense.productId) {
    const product = await id.client
      .from("products")
      .select("id")
      .eq("tenant_id", id.tenantId)
      .eq("id", expense.productId)
      .eq("marketplace", expense.marketplace)
      .eq("currency", expense.currency)
      .maybeSingle();
    if (product.error || !product.data)
      return res
        .status(400)
        .json({ error: "Expense product unavailable in selected marketplace" });
  }
  const result = await id.client
    .from("expenses")
    .insert({ tenant_id: id.tenantId, id: expense.id, data: expense });
  if (result.error) throw result.error;
  await audit(id, "expense_created", expense.id);
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.delete("/expenses/:id", async (req, res) => {
  const id = identity(res);
  const result = await id.client
    .from("expenses")
    .delete()
    .eq("tenant_id", id.tenantId)
    .eq("id", req.params.id);
  if (result.error) throw result.error;
  await audit(id, "expense_removed", String(req.params.id));
  res.json(await loadLiveWorkspace(id));
});
liveRouter.patch("/preferences", async (req, res) => {
  const id = identity(res),
    data = preferencesSchema.parse(req.body);
  const current = await id.client
    .from("preferences")
    .select("data")
    .eq("tenant_id", id.tenantId)
    .maybeSingle();
  if (current.error) throw current.error;
  const result = await id.client.from("preferences").upsert({
    tenant_id: id.tenantId,
    data: { ...current.data?.data, ...data },
  });
  if (result.error) throw result.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/alerts/:id/dismiss", async (req, res) => {
  const id = identity(res);
  const result = await id.client
    .from("dismissed_alerts")
    .upsert({ tenant_id: id.tenantId, id: req.params.id });
  if (result.error) throw result.error;
  res.json(await loadLiveWorkspace(id));
});
liveRouter.post("/purchase-orders", async (req, res) => {
  const id = identity(res),
    order = {
      ...purchaseSchema.parse(req.body),
      id: randomUUID(),
      created: new Date().toISOString().slice(0, 10),
      status: "Draft",
    };
  const product = await id.client
    .from("products")
    .select("id")
    .eq("tenant_id", id.tenantId)
    .eq("id", order.productId)
    .maybeSingle();
  if (product.error || !product.data)
    return res.status(404).json({ error: "Product unavailable" });
  const result = await id.client
    .from("purchase_orders")
    .insert({ tenant_id: id.tenantId, id: order.id, data: order });
  if (result.error) throw result.error;
  res.status(201).json(await loadLiveWorkspace(id));
});
liveRouter.patch("/purchase-orders/:id", async (req, res) => {
  const id = identity(res);
  const { status } = z
    .object({ status: z.enum(["Ordered", "Received"]) })
    .strict()
    .parse(req.body);
  const result = await id.client.rpc("transition_purchase_order", {
    p_tenant: id.tenantId,
    p_id: req.params.id,
    p_status: status,
  });
  if (result.error) throw result.error;
  await audit(
    id,
    "purchase_order_" + status.toLowerCase(),
    String(req.params.id),
  );
  res.json(await loadLiveWorkspace(id));
});
liveRouter.use("/amazon/private", privateAmazonRouter);
liveRouter.post("/amazon/authorize", async (req, res) => {
  if (process.env.AMAZON_AUTHORIZATION_VERIFIED !== "true")
    return res.status(503).json({
      error:
        "Amazon developer authorization is under review. Live connections are disabled.",
    });
  const id = identity(res);
  const { provider, marketplace } = z
    .object({
      provider: z.enum(["sp", "ads"]),
      marketplace: z.enum(["IN", "US"]).default("IN"),
    })
    .strict()
    .parse(req.body);
  const appId = process.env.AMAZON_APPLICATION_ID,
    redirect = process.env.AMAZON_REDIRECT_URI,
    key = process.env.TOKEN_ENCRYPTION_KEY;
  if (
    !redirect ||
    !key ||
    !(provider === "sp" ? appId : process.env.AMAZON_ADS_CLIENT_ID)
  )
    return res.status(503).json({
      error:
        "Configure registered Amazon application, callback and encryption key first",
    });
  const state = randomBytes(32).toString("hex");
  const market = marketplaces[marketplace];
  const stored = await serviceClient().rpc("store_oauth_state", {
    p_hash: hashState(state),
    p_tenant: id.tenantId,
    p_user: id.userId,
    p_provider: provider,
    p_region: market.region,
    p_marketplace: marketplace,
  });
  if (stored.error) throw stored.error;
  const url = new URL(
    provider === "sp"
      ? market.consent + "/apps/authorize/consent"
      : "https://www.amazon.com/ap/oa",
  );
  url.searchParams.set("state", state);
  if (provider === "sp") {
    url.searchParams.set("application_id", appId!);
    url.searchParams.set("redirect_uri", redirect);
  } else {
    url.searchParams.set("client_id", process.env.AMAZON_ADS_CLIENT_ID!);
    url.searchParams.set("scope", "advertising::campaign_management");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirect);
  }
  res.json({ url: url.toString() });
});
liveRouter.get("/amazon/status", async (_req, res) => {
  const id = identity(res);
  const server = serviceClient();
  const connected = [];
  for (const provider of ["sp", "ads"]) {
    const result = await server.rpc("read_credential", {
      p_tenant: id.tenantId,
      p_provider: provider,
    });
    if (result.error) throw result.error;
    const row = result.data?.[0];
    connected.push({
      provider,
      connected: !!row,
      marketplace: row?.marketplace ?? null,
      authorizedAt: row?.updated_at ?? null,
    });
  }
  const jobs = await id.client
    .from("sync_jobs")
    .select("id,provider,status,created_at,finished_at,error_code,checkpoint")
    .eq("tenant_id", id.tenantId)
    .order("created_at", { ascending: false })
    .limit(15);
  if (jobs.error) throw jobs.error;
  res.json({ connections: connected, jobs: jobs.data });
});
liveRouter.post("/amazon/sync", async (req, res) => {
  const id = identity(res);
  const options = z
    .object({
      provider: z.enum(["sp", "ads"]),
      start: z.iso.date(),
      end: z.iso.date(),
      profileId: z.string().regex(/^\d+$/).optional(),
    })
    .strict()
    .parse(req.body);
  if (options.start > options.end)
    return res.status(400).json({ error: "Invalid date range" });
  const job = await startSync(id, options);
  res.status(202).json({ jobId: job });
});
