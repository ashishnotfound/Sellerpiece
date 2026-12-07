import { randomUUID } from "node:crypto";
import {
  AmazonClient,
  decimalMinor,
  lwaToken,
  marketplaces,
  normalizeTransaction,
  type Region,
  type Transaction,
} from "./amazon";
import { decryptToken } from "./crypto";
import { catalogQuery } from "./catalog-query";
import {
  orderPageSchema,
  listingsPageSchema,
  inventoryPageSchema,
  adReportSchema,
  limitedResponseBody,
} from "./amazon-schemas";
import { type Identity, serviceClient, readRows } from "./supabase";
import type {
  Campaign,
  FinancialEvent,
  Order,
  Product,
} from "../src/domain/types";
type Options = {
  provider: "sp" | "ads";
  start: string;
  end: string;
  profileId?: string;
};
export function createOrderEstimateEvents(
  tenant: string, order: Order, sale: number,
  cost: { unit_cost: number; effective_date: string; reviewed_zero: boolean } | null,
): FinancialEvent[] {
  const orderId = order.id.slice(0, order.id.lastIndexOf(":"));
  if (cost && (cost.unit_cost < 0 || !Number.isSafeInteger(cost.unit_cost) || !Number.isSafeInteger(cost.unit_cost * order.units)))
    throw new Error("Invalid COGS minor units");
  const values = [["sale", sale], ...(cost && cost.effective_date <= order.date && (cost.unit_cost > 0 || cost.reviewed_zero)
    ? [["cogs", cost.unit_cost * order.units]] : [])] as ["sale" | "cogs", number][];
  return values.map(([kind, amount]) => ({
    id: `${order.id}:${kind}`, tenantId: tenant, marketplace: order.marketplace,
    currency: order.currency, date: order.date, kind, amount,
    productId: order.productId, orderId, status: "estimated",
    source: kind === "cogs" ? "configured-cogs" : "order-estimate",
    componentKey: `${orderId}:${order.productId}:${kind}`,
  }));
}
type AmazonOrder = {
  orderId: string;
  createdTime: string;
  programs?: string[];
  fulfillment?: { fulfillmentStatus: string; fulfilledBy: string };
  orderItems: {
    orderItemId: string;
    quantityOrdered: number;
    product: {
      sellerSku: string;
      asin: string;
      title?: string;
      price?: { unitPrice: { amount: string; currencyCode: string } };
    };
    proceeds?: {
      breakdowns: {
        type: string;
        subtotal: { amount: string; currencyCode: string };
      }[];
    };
    fulfillment?: {
      shipping?: { shippingConstraints?: { cashOnDelivery?: string } };
    };
  }[];
};
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export async function clientFor(
  tenant: string,
  provider: "sp" | "ads",
  profile?: string,
) {
  const server = serviceClient();
  const result = await server.rpc("read_credential", {
    p_tenant: tenant,
    p_provider: provider,
  });
  if (result.error) throw result.error;
  const credential = result.data?.[0];
  if (!credential) throw new Error("Authorize Amazon before synchronization");
  const token = await lwaToken(provider, {
    refreshToken: decryptToken(
      credential.encrypted_token,
      process.env.TOKEN_ENCRYPTION_KEY ?? "",
    ),
  });
  return {
    client: new AmazonClient(
      provider,
      credential.region as Region,
      token.access_token,
      process.env[
        provider === "sp" ? "AMAZON_LWA_CLIENT_ID" : "AMAZON_ADS_CLIENT_ID"
      ] ?? "",
      profile,
    ),
    credential,
  };
}
export async function startSync(identity: Identity, options: Options) {
  if (process.env.VERCEL)
    throw Object.assign(
      new Error(
        "Financial and catalog synchronization requires the persistent worker until its resumable synchronization adapter is deployed. No sync was started.",
      ),
      { status: 503 },
    );
  await clientFor(identity.tenantId, options.provider, options.profileId);
  const id = randomUUID(),
    server = serviceClient();
  const result = await server.from("sync_jobs").insert({
    id,
    tenant_id: identity.tenantId,
    provider: options.provider,
    status: "queued",
    checkpoint: { ...options },
  });
  if (result.error) {
    if (result.error.code === "23505")
      throw Object.assign(new Error("A synchronization is already running"), {
        status: 409,
      });
    throw result.error;
  }
  void runSync(identity.tenantId, id, options).catch((error) =>
    console.error(
      JSON.stringify({
        event: "sync_failed",
        jobId: id,
        errorType: (error as Error).name,
      }),
    ),
  );
  return id;
}
async function runSync(tenant: string, jobId: string, options: Options) {
  const server = serviceClient();
  const check = (result: { error: unknown }) => {
    if (result.error) throw result.error;
  };
  let claimed;
  try {
    const claim = await server
      .from("sync_jobs")
      .update({ status: "running", started_at: new Date().toISOString() })
      .eq("id", jobId)
      .eq("tenant_id", tenant)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    check(claim);
    claimed = claim.data;
  } catch (error) {
    // If the claim committed but its response was lost, leave the running job
    // for reconciliation. Only a job that is still queued can be released here.
    check(
      await server
        .from("sync_jobs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_code: "sync_claim_failed",
        })
        .eq("id", jobId)
        .eq("tenant_id", tenant)
        .eq("status", "queued"),
    );
    throw error;
  }
  if (!claimed) return;
  try {
    const result =
      options.provider === "sp"
        ? await syncSp(tenant, options)
        : await syncAds(tenant, options);
    check(
      await server
        .from("sync_jobs")
        .update({
          status: "succeeded",
          finished_at: new Date().toISOString(),
          checkpoint: { ...options, ...result },
        })
        .eq("id", jobId)
        .eq("tenant_id", tenant)
        .eq("status", "running"),
    );
  } catch (error) {
    check(
      await server
        .from("sync_jobs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_code: (error instanceof Error ? error.message : "Legacy synchronization failed")
            .replace(/[^a-zA-Z0-9 :_-]/g, "")
            .slice(0, 180) || "Legacy synchronization failed",
        })
        .eq("id", jobId)
        .eq("tenant_id", tenant)
        .eq("status", "running"),
    );
    throw error;
  }
}
async function syncSp(tenant: string, options: Options) {
  const server = serviceClient();
  const { client, credential } = await clientFor(tenant, "sp");
  const marketplace = credential.marketplace as "IN" | "US";
  const market = marketplaces[marketplace];
  const stored = await readRows<{ data: Product }>(server, "products", tenant);
  const products = new Map(stored.map((r) => [r.data.id, r.data]));
  const checked = (r: { error: unknown }) => {
    if (r.error) throw r.error;
  };
  const before = new Date(
    Math.min(
      new Date(options.end + "T23:59:59Z").getTime(),
      Date.now() - 180000,
    ),
  ).toISOString();
  const after = options.start + "T00:00:00Z";
  if (after > before)
    throw new Error(
      "Amazon requires the range to end at least two minutes in the past",
    );
  let pages = 0,
    orderCount = 0,
    unmapped = 0,
    next: string | undefined;
  const seen = new Set<string>();
  do {
    const query: Record<string, string> = {
      marketplaceIds: market.id,
      lastUpdatedAfter: after,
      lastUpdatedBefore: before,
      includedData: "PROCEEDS,FULFILLMENT",
      maxResultsPerPage: "100",
    };
    if (next) query.paginationToken = next;
    const page = await client.request<{
      orders: AmazonOrder[];
      pagination?: { nextToken?: string };
    }>("/orders/2026-01-01/orders", query);
    orderPageSchema.parse(page);
    for (const raw of page.orders) {
      // The requested fields exclude buyer and recipient PII.
      checked(
        await server.from("raw_imports").upsert({
          tenant_id: tenant,
          provider: "orders",
          id: raw.orderId,
          data: raw,
          imported_at: new Date().toISOString(),
        }),
      );
      const cancelled = raw.fulfillment?.fulfillmentStatus === "CANCELLED";
      for (const item of raw.orderItems) {
        const productId = `${marketplace}:${item.product.sellerSku}`;
        const existing = products.get(productId);
        const price = item.product.price?.unitPrice;
        if (price && price.currencyCode !== market.currency)
          throw new Error("Unexpected product price currency");
        const itemCharge = item.proceeds?.breakdowns.find(
          (b) => b.type === "ITEM",
        )?.subtotal;
        if (itemCharge && itemCharge.currencyCode !== market.currency)
          throw new Error("Unexpected order currency");
        const sale = cancelled
          ? 0
          : itemCharge
            ? decimalMinor(itemCharge.amount)
            : price
              ? decimalMinor(price.amount) * item.quantityOrdered
              : 0;
        const product: Product = existing ?? {
          id: productId,
          sku: item.product.sellerSku,
          asin: item.product.asin,
          name: item.product.title ?? item.product.sellerSku,
          category: "Amazon product",
          color: "#a6b5c6",
          marketplace,
          currency: market.currency,
          price: price
            ? decimalMinor(price.amount)
            : item.quantityOrdered
              ? Math.round(sale / item.quantityOrdered)
              : 0,
          cost: 0,
          stock: 0,
          inbound: 0,
          leadDays: 30,
          safetyDays: 14,
          tags: [],
          group: "",
        };
        products.set(productId, product);
        checked(
          await server.from("products").upsert({
            tenant_id: tenant,
            id: product.id,
            marketplace,
            currency: market.currency,
            data: product,
          }),
        );
        const order: Order = {
          id: `${raw.orderId}:${item.orderItemId}`,
          productId,
          date: raw.createdTime.slice(0, 10),
          marketplace,
          currency: market.currency,
          units: item.quantityOrdered,
          sales: sale,
          status: cancelled
            ? "Cancelled"
            : raw.fulfillment?.fulfillmentStatus === "SHIPPED"
              ? "Shipped"
              : "Pending",
          fulfillment: raw.programs?.includes("AMAZON_EASY_SHIP")
            ? "Easy Ship"
            : raw.fulfillment?.fulfilledBy === "AMAZON"
              ? "FBA"
              : "FBM",
          payment:
            item.fulfillment?.shipping?.shippingConstraints?.cashOnDelivery ===
            "MANDATORY"
              ? "COD"
              : "Prepaid",
        };
        checked(
          await server.from("orders").upsert({
            tenant_id: tenant,
            id: order.id,
            marketplace,
            currency: market.currency,
            order_date: order.date,
            data: order,
          }),
        );
        if (cancelled) {
          checked(
            await server
              .from("financial_events")
              .delete()
              .eq("tenant_id", tenant)
              .in("source", ["order-estimate", "configured-cogs"])
              .like("id", `${order.id}:%`),
          );
          continue;
        }
        const costRows = await server
          .from("cost_history")
          .select("unit_cost,effective_date,zero_reviewed_at")
          .eq("tenant_id", tenant)
          .eq("product_id", productId)
          .lte("effective_date", order.date)
          .order("effective_date", { ascending: false })
          .limit(1);
        checked(costRows);
        const row = costRows.data?.[0];
        const cost = row ? { unit_cost: row.unit_cost, effective_date: row.effective_date,
          reviewed_zero: Boolean(row.zero_reviewed_at) } : null;
        for (const event of createOrderEstimateEvents(tenant, order, sale, cost)) {
          await persistEvent(event);
        }
        if (!cost || (cost.unit_cost === 0 && !cost.reviewed_zero)) {
          checked(await server.from("financial_events").delete().eq("tenant_id", tenant)
            .eq("source", "configured-cogs").eq("id", `${order.id}:cogs`));
        }
      }
      orderCount++;
    }
    next = page.pagination?.nextToken;
    pages++;
    if (next) {
      if (seen.has(next)) throw new Error("Repeated Amazon pagination token");
      seen.add(next);
      if (pages >= 500) throw new Error("Import page limit exceeded");
      // AmazonClient paces the next request from the operation's rate header
      // and applies bounded Retry-After/backoff when throttled.
    }
  } while (next);
  next = undefined;
  pages = 0;
  seen.clear();
  let transactions = 0;
  do {
    const query: Record<string, string> = {
      marketplaceId: market.id,
      postedAfter: after,
      postedBefore: before,
    };
    if (next) query.nextToken = next;
    const page = await client.request<{
      payload: { transactions?: Transaction[]; nextToken?: string };
    }>("/finances/2024-06-19/transactions", query);
    for (const raw of page.payload.transactions ?? []) {
      const normalized = normalizeTransaction(raw, tenant, marketplace);
      unmapped += normalized.unknown.length;
      checked(
        await server.from("raw_imports").upsert({
          tenant_id: tenant,
          provider: "finances",
          id: raw.transactionId,
          data: { raw, unmapped: normalized.unknown },
          imported_at: new Date().toISOString(),
        }),
      );
      for (const event of normalized.events) await persistEvent(event);
      transactions++;
    }
    next = page.payload.nextToken;
    pages++;
    if (next) {
      if (seen.has(next))
        throw new Error("Repeated financial pagination token");
      seen.add(next);
      if (pages >= 500) throw new Error("Import page limit exceeded");
      await pause(2000);
    }
  } while (next);
  if (credential.seller_id) {
    await syncListings(
      client,
      tenant,
      credential.seller_id,
      marketplace,
      products,
    );
  }
  await syncInventory(client, tenant, marketplace, products);
  return {
    orders: orderCount,
    transactions,
    unmapped,
    through: before,
    dataDelayNotice:
      "Financial events can lag 48 hours; unmapped components require review.",
  };
}
async function persistEvent(event: FinancialEvent) {
  const client = serviceClient();
  if (event.status === "actual") {
    const prior = await client
      .from("financial_events")
      .select("amount,kind,currency")
      .eq("tenant_id", event.tenantId)
      .eq("marketplace", event.marketplace)
      .eq("source", event.source)
      .eq("id", event.id)
      .maybeSingle();
    if (prior.error) throw prior.error;
    if (
      prior.data &&
      (prior.data.amount !== event.amount ||
        prior.data.kind !== event.kind ||
        prior.data.currency !== event.currency)
    )
      throw new Error("Conflicting actual event requires reconciliation");
  }
  const result = await client.from("financial_events").upsert(
    {
      tenant_id: event.tenantId,
      id: event.id,
      marketplace: event.marketplace,
      currency: event.currency,
      source: event.source,
      component_key: event.componentKey,
      kind: event.kind,
      amount: event.amount,
      event_date: event.date,
      status: event.status,
      data: event,
    },
    {
      onConflict: "tenant_id,marketplace,source,id",
      ignoreDuplicates: event.status === "actual",
    },
  );
  if (result.error) throw result.error;
}
async function syncListings(
  client: AmazonClient,
  tenant: string,
  seller: string,
  marketplace: "IN" | "US",
  products: Map<string, Product>,
) {
  const server = serviceClient(),
    before = new Date().toISOString();
  const watermark = await server
    .from("catalog_sync_watermarks")
    .select("seller_id,last_success_at")
    .eq("tenant_id", tenant)
    .eq("marketplace", marketplace)
    .maybeSingle();
  if (watermark.error) throw watermark.error;
  const since =
    watermark.data?.seller_id === seller
      ? watermark.data.last_success_at
      : undefined;
  let unknownSku = false;
  let next: string | undefined,
    pages = 0;
  const seen = new Set<string>();
  do {
    const query = catalogQuery(marketplace, next, since, before);
    const page = await client.request<{
      items: {
        sku: string;
        summaries?: { asin: string; itemName: string }[];
        fulfillmentAvailability?: { quantity: number }[];
      }[];
      pagination?: { nextToken?: string };
    }>(`/listings/2021-08-01/items/${encodeURIComponent(seller)}`, query);
    listingsPageSchema.parse(page);
    const updates = [];
    for (const item of page.items) {
      const product = products.get(`${marketplace}:${item.sku}`);
      if (!product) {
        unknownSku = true;
        continue;
      }
      const updated = {
        ...product,
        name: item.summaries?.[0]?.itemName ?? product.name,
        asin: item.summaries?.[0]?.asin ?? product.asin,
      };
      if (updated.name === product.name && updated.asin === product.asin)
        continue;
      updates.push({
        tenant_id: tenant,
        id: updated.id,
        marketplace,
        currency: updated.currency,
        data: updated,
      });
      products.set(updated.id, updated);
    }
    if (updates.length) {
      const r = await server.from("products").upsert(updates);
      if (r.error) throw r.error;
    }
    next = page.pagination?.nextToken;
    if (next) {
      if (seen.has(next) || ++pages > 500)
        throw new Error("Listing pagination limit");
      seen.add(next);
      await pause(1000);
    }
  } while (next);
  if (!unknownSku) {
    const saved = await server
      .from("catalog_sync_watermarks")
      .upsert({
        tenant_id: tenant,
        marketplace,
        seller_id: seller,
        last_success_at: before,
      });
    if (saved.error) throw saved.error;
  }
}
async function syncInventory(
  client: AmazonClient,
  tenant: string,
  marketplace: "IN" | "US",
  products: Map<string, Product>,
) {
  let next: string | undefined,
    pages = 0;
  const seen = new Set<string>();
  do {
    const query: Record<string, string> = {
      granularityType: "Marketplace",
      granularityId: marketplaces[marketplace].id,
      marketplaceIds: marketplaces[marketplace].id,
      details: "true",
    };
    if (next) query.nextToken = next;
    const page = await client.request<{
      payload: {
        inventorySummaries: {
          sellerSku: string;
          inventoryDetails?: {
            fulfillableQuantity?: number;
            inboundWorkingQuantity?: number;
            inboundShippedQuantity?: number;
            inboundReceivingQuantity?: number;
          };
        }[];
      };
      pagination?: { nextToken?: string };
    }>("/fba/inventory/v1/summaries", query);
    inventoryPageSchema.parse(page);
    for (const item of page.payload.inventorySummaries) {
      const product = products.get(`${marketplace}:${item.sellerSku}`);
      if (!product) continue;
      const details = item.inventoryDetails;
      const updated = {
        ...product,
        stock: details?.fulfillableQuantity ?? 0,
        inbound:
          (details?.inboundWorkingQuantity ?? 0) +
          (details?.inboundShippedQuantity ?? 0) +
          (details?.inboundReceivingQuantity ?? 0),
      };
      const r = await serviceClient().from("products").upsert({
        tenant_id: tenant,
        id: updated.id,
        marketplace,
        currency: updated.currency,
        data: updated,
      });
      if (r.error) throw r.error;
      const snapshot = await serviceClient()
        .from("inventory_snapshots")
        .insert({
          tenant_id: tenant,
          id: randomUUID(),
          observed_at: new Date().toISOString(),
          data: updated,
        });
      if (snapshot.error) throw snapshot.error;
    }
    next = page.pagination?.nextToken;
    if (next) {
      if (seen.has(next) || ++pages > 500)
        throw new Error("Inventory pagination limit");
      seen.add(next);
      await pause(500);
    }
  } while (next);
}
async function syncAds(tenant: string, options: Options) {
  if (!options.profileId)
    throw new Error("Select an authorized advertising profile");
  const { client, credential } = await clientFor(
    tenant,
    "ads",
    options.profileId,
  );
  const profiles =
    await client.request<{ profileId: number; countryCode: string }[]>(
      "/v2/profiles",
    );
  if (
    !profiles.some(
      (p) =>
        String(p.profileId) === options.profileId &&
        p.countryCode === credential.marketplace,
    )
  )
    throw new Error(
      "Advertising profile does not match the authorized marketplace",
    );
  const report = await client.request<{ reportId: string }>(
    "/reporting/reports",
    {},
    {
      method: "POST",
      headers: {
        "Content-Type": "application/vnd.createasyncreportrequest.v3+json",
      },
      body: JSON.stringify({
        name: "Ledgerboard campaign import",
        startDate: options.start,
        endDate: options.end,
        configuration: {
          adProduct: "SPONSORED_PRODUCTS",
          groupBy: ["campaign"],
          columns: [
            "date",
            "campaignId",
            "campaignName",
            "cost",
            "sales14d",
            "clicks",
            "impressions",
            "purchases14d",
          ],
          reportTypeId: "spCampaigns",
          timeUnit: "DAILY",
          format: "GZIP_JSON",
        },
      }),
    },
  );
  let ready: { status: string; url?: string } | undefined;
  for (let attempt = 0; attempt < 120; attempt++) {
    ready = await client.request<{ status: string; url?: string }>(
      `/reporting/reports/${encodeURIComponent(report.reportId)}`,
    );
    if (ready.status === "COMPLETED") break;
    if (ready.status === "FAILED")
      throw new Error("Amazon advertising report failed");
    await pause(30000);
  }
  if (!ready?.url)
    throw new Error(
      "Advertising report not ready; retry synchronization later",
    );
  const url = new URL(ready.url);
  if (
    url.protocol !== "https:" ||
    !(
      url.hostname.endsWith(".amazonaws.com") ||
      url.hostname.endsWith(".amazon.com")
    )
  )
    throw new Error("Unexpected advertising report URL");
  const response = await fetch(url, {
    signal: AbortSignal.timeout(60000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Advertising report download failed");
  const compressed = await limitedResponseBody(response, 50000000);
  const { gunzipSync } = await import("node:zlib");
  const rows = adReportSchema.parse(
    JSON.parse(
      gunzipSync(compressed, { maxOutputLength: 100000000 }).toString("utf8"),
    ),
  );
  const currency = marketplaces[credential.marketplace as "IN" | "US"].currency;
  const server = serviceClient();
  const campaigns = new Map<string, Campaign>();
  const existing = await readRows<{ data: Campaign }>(
    server,
    "campaigns",
    tenant,
  );
  for (const r of existing) campaigns.set(r.data.id, r.data);
  for (const r of rows) {
    const id = `${options.profileId}:${r.campaignId}`;
    const campaign = campaigns.get(id) ?? {
      id,
      name: r.campaignName,
      marketplace: credential.marketplace,
      currency,
      status: "Active",
      type: "Sponsored Products",
      productId: "",
      daily: [],
    };
    const day = {
      date: r.date,
      spend: decimalMinor(r.cost),
      sales: decimalMinor(r.sales14d),
      clicks: r.clicks,
      impressions: r.impressions,
      orders: r.purchases14d,
    };
    campaign.daily = campaign.daily.filter((d) => d.date !== day.date);
    campaign.daily.push(day);
    campaigns.set(id, campaign);
    await persistEvent({
      id: `ads:${id}:${r.date}`,
      tenantId: tenant,
      marketplace: credential.marketplace,
      currency,
      date: r.date,
      kind: "advertising",
      amount: day.spend,
      status: "actual",
      componentKey: `ads:${id}:${r.date}`,
      source: "amazon-ads",
    });
  }
  for (const c of campaigns.values()) {
    const result = await server
      .from("campaigns")
      .upsert({ tenant_id: tenant, id: c.id, data: c });
    if (result.error) throw result.error;
  }
  return { reportId: report.reportId, rows: rows.length };
}
