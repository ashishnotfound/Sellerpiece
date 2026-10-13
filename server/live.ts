import express from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  authenticate,
  loadLiveWorkspace,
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
} from "./validation";
import { marketplaces, lwaToken } from "./amazon";
import { encryptToken, hashState } from "./crypto";
import { startSync } from "./sync";
import { sameOrigin } from "./sessions";
export const liveRouter = express.Router();
liveRouter.use((req, res, next) => {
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
    next();
  } catch (error) {
    next(error);
  }
});
const identity = (res: express.Response) => res.locals.identity as Identity;
liveRouter.get("/workspace", async (_req, res) =>
  res.json(await loadLiveWorkspace(identity(res))),
);
liveRouter.use((req, res, next) => {
  if (req.method !== "GET") requireWriter(identity(res));
  next();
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
  const result = await id.client
    .from("preferences")
    .upsert({ tenant_id: id.tenantId, data });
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
liveRouter.post("/amazon/authorize", async (req, res) => {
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
