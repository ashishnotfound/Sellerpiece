import { Router, type Response } from "express";
import { z } from "zod";
import {
  currencyCode,
  expenseRecord,
  inventoryRecord,
  ledgerRecord,
  marketCode,
  orderDateSort,
  orderRecord,
  productRecord,
  recommendationJob,
  settlementRecord,
  syncJobRow,
  type FinancialCompleteness,
  type FinancialMetrics,
  type FrontendBootstrap,
  type FrontendError,
  type FrontendFinance,
  type FrontendInventoryHealth,
  type InventoryBand,
  type ProductLeader,
  type FrontendProductLeaders,
  type FrontendRecommendations,
  type FrontendResponse,
  type FrontendSyncStatus,
  type ProductProfitRow,
} from "../src/domain/frontend-contract";
import {
  analytics,
  createCostLookup,
  productAnalytics,
  summarize,
} from "../src/domain/finance";
import type { FinancialEvent } from "../src/domain/types";
import { encodeRecordCursor, recordCursorFilter } from "./records-pagination";
import {
  loadFinancialWorkspace,
  readRows,
  serviceClient,
  type Identity,
} from "./supabase";

const noQuery = z.strictObject({});
const pageFields = {
  cursor: z.string().max(8192).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
};
const dimensions = {
  currency: currencyCode.optional(),
  marketplace: marketCode.optional(),
};
const recordsQuery = z
  .strictObject({
    ...pageFields,
    ...dimensions,
    sort: orderDateSort.optional(),
    start: z.iso.date().optional(),
    end: z.iso.date().optional(),
    q: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[\p{L}\p{N} -]+$/u)
      .optional(),
  })
  .refine((q) => !q.start || !q.end || q.start <= q.end);
const financeFields = {
  start: z.iso.date(),
  end: z.iso.date(),
  currency: currencyCode,
  marketplace: marketCode.optional(),
};
const boundedWindow = ({ start, end }: { start: string; end: string }) =>
  start <= end && Date.parse(end) - Date.parse(start) <= 365 * 86_400_000;
const financeQuery = z.strictObject(financeFields).refine(boundedWindow);
const financeReadQuery = z
  .strictObject({
    ...financeFields,
    summary: z.literal("1").optional(),
  })
  .refine(boundedWindow);
const productLeadersQuery = z
  .strictObject({
    ...financeFields,
    growth: z.literal("1").optional(),
  })
  .refine(boundedWindow);
const productFinanceQuery = z
  .strictObject({ ...financeFields, ...pageFields })
  .refine(boundedWindow);
const inventoryHealthQuery = z.strictObject({
  currency: currencyCode,
  marketplace: marketCode.optional(),
});

const collections = {
  products: {
    table: "products",
    keys: ["id"],
    schema: productRecord,
    dimensions: "columns",
  },
  inventory: {
    table: "products",
    keys: ["id"],
    schema: inventoryRecord,
    dimensions: "columns",
  },
  orders: {
    table: "orders",
    keys: ["marketplace", "id"],
    schema: orderRecord,
    dimensions: "columns",
    date: "order_date",
  },
  ledger: {
    table: "financial_events",
    keys: ["marketplace", "source", "id"],
    schema: ledgerRecord,
    dimensions: "columns",
    date: "event_date",
  },
  fees: {
    table: "financial_events",
    keys: ["marketplace", "source", "id"],
    schema: ledgerRecord,
    dimensions: "columns",
    date: "event_date",
    kind: "fees",
  },
  refunds: {
    table: "financial_events",
    keys: ["marketplace", "source", "id"],
    schema: ledgerRecord,
    dimensions: "columns",
    date: "event_date",
    kind: "refund",
  },
  reimbursements: {
    table: "financial_events",
    keys: ["marketplace", "source", "id"],
    schema: ledgerRecord,
    dimensions: "columns",
    date: "event_date",
    kind: "reimbursement",
  },
  expenses: {
    table: "expenses",
    keys: ["id"],
    schema: expenseRecord,
    dimensions: "json",
    date: "data->>date",
  },
  settlements: {
    table: "settlements",
    keys: ["id"],
    schema: settlementRecord,
    dimensions: "json",
    date: "data->>expectedDate",
  },
} as const;
const collectionName = z.enum([
  "products",
  "inventory",
  "orders",
  "ledger",
  "fees",
  "refunds",
  "reimbursements",
  "expenses",
  "settlements",
]);
type Collection = (typeof collections)[keyof typeof collections];
type RecordQuery = z.infer<typeof recordsQuery>;

const identity = (res: Response) => res.locals.identity as Identity;
function send<T>(res: Response, data: T, nextCursor?: string | null) {
  const result: FrontendResponse<T> = {
    data,
    meta: {
      asOf: new Date().toISOString(),
      source: "live",
      ...(nextCursor === undefined ? {} : { nextCursor }),
    },
  };
  return res.set("Cache-Control", "no-store").json(result);
}

export function sendFrontendError(res: Response, error: unknown) {
  const status =
    error instanceof z.ZodError
      ? 400
      : (error as { status?: number } | null)?.status;
  const errors = {
    400: ["INVALID_REQUEST", "Check the requested filters or cursor."],
    401: ["UNAUTHENTICATED", "Sign in to continue."],
    403: [
      "FORBIDDEN",
      "This workspace or operation is unavailable to your account.",
    ],
    404: ["NOT_FOUND", "This resource is unavailable."],
    409: ["WORKSPACE_CHANGED", "Refresh the session or select a workspace."],
    413: [
      "RANGE_TOO_LARGE",
      "Select a shorter period, narrower scope, or a paginated resource.",
    ],
    429: ["RATE_LIMITED", "Wait before retrying this request."],
    503: ["UNAVAILABLE", "This data is temporarily unavailable."],
    500: ["INTERNAL_ERROR", "The request could not be completed."],
  } as const;
  const mapped =
    status && Object.hasOwn(errors, status)
      ? (status as keyof typeof errors)
      : 500;
  const [code, message] = errors[mapped];
  const body: FrontendError = { error: { code, message } };
  if (mapped === 500)
    console.error(
      JSON.stringify({
        event: "frontend_read_failed",
        name: error instanceof Error ? error.name : "DatabaseError",
      }),
    );
  return res.set("Cache-Control", "no-store").status(mapped).json(body);
}

function parseStored<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error("Stored frontend record does not match its contract");
  return result.data;
}

async function collectionPage(
  id: Identity,
  collection: Collection,
  input: RecordQuery,
  scopeKey: string,
) {
  const columns = input.sort
    ? (["order_date", ...collections.orders.keys] as const)
    : collection.keys;
  const descending = input.sort === "date-desc" ? "order_date" : undefined;
  const scope = JSON.stringify([
    id.tenantId,
    scopeKey,
    input.marketplace,
    input.currency,
    input.start,
    input.end,
    ...(input.q ? [input.q] : []),
    ...(input.sort ? [{ sort: input.sort }] : []),
  ]);
  let query = id.client
    .from(collection.table)
    .select([...columns, "data"].join(","))
    .eq("tenant_id", id.tenantId);
  const dimensionPrefix = collection.dimensions === "json" ? "data->>" : "";
  if (input.marketplace)
    query = query.eq(dimensionPrefix + "marketplace", input.marketplace);
  if (input.currency)
    query = query.eq(dimensionPrefix + "currency", input.currency);
  if ("date" in collection) {
    if (input.start) query = query.gte(collection.date, input.start);
    if (input.end) query = query.lte(collection.date, input.end);
  }
  if ("kind" in collection) query = query.eq("kind", collection.kind);
  if (input.q) {
    if (collection === collections.orders)
      query = query.ilike("data->>amazonOrderId", `%${input.q}%`);
    else if (
      collection === collections.products ||
      collection === collections.inventory
    )
      query = query.or(
        ["name", "sku", "asin"]
          .map((key) => `data->>${key}.ilike.*${input.q}*`)
          .join(","),
      );
    else
      throw Object.assign(
        new Error("This collection does not support search"),
        { status: 400 },
      );
  }
  for (const key of columns)
    query = query.order(key, { ascending: key !== descending });
  if (input.cursor)
    query = query.or(
      recordCursorFilter(input.cursor, scope, columns, descending),
    );
  const result = await query.limit(input.limit + 1);
  if (result.error) throw result.error;
  const rowSchema = z.object({
    id: z.string(),
    marketplace: z.string().optional(),
    source: z.string().optional(),
    order_date: z.iso.date().optional(),
    data: z.unknown(),
  });
  const rows = parseStored(z.array(rowSchema), result.data);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const nextCursor =
    rows.length > input.limit && last
      ? encodeRecordCursor(
          scope,
          columns,
          parseStored(
            z.record(z.string(), z.string()),
            Object.fromEntries(columns.map((key) => [key, last[key]])),
          ),
        )
      : null;
  return { page, nextCursor };
}

const productForFinance = productRecord.extend({
  category: z.string(),
  color: z.string(),
  cost: z.number(),
  stock: z.number(),
  inbound: z.number(),
  leadDays: z.number(),
  safetyDays: z.number(),
  tags: z.array(z.string()),
  group: z.string(),
});

function completeness(
  activity: boolean,
  missing: number,
  estimated: boolean,
): FinancialCompleteness {
  if (missing) return "missing_cost";
  if (!activity) return "no_activity";
  return estimated ? "estimated" : "complete";
}

function financialMetrics(
  totals: ReturnType<typeof summarize>,
  activity: boolean,
  missingCostLines: number,
): FinancialMetrics {
  const status = completeness(activity, missingCostLines, totals.estimated);
  return {
    sales: totals.sales,
    netSales: totals.netSales,
    discounts: totals.discounts,
    refunds: totals.refunds,
    amazonFees: totals.fees,
    reimbursement: totals.reimbursements,
    expenses: totals.expenses,
    advertising: totals.advertising,
    shipping: totals.shipping,
    taxes: totals.taxes,
    cogs: totals.cogs,
    payout: totals.payout,
    netProfit:
      status === "no_activity" || status === "missing_cost"
        ? null
        : totals.netProfit,
    completeness: status,
    missingCostLines,
  };
}

export const frontendReadRouter = Router();
frontendReadRouter.get("/settlements/summary", async (req, res) => {
  const { counts, ...input } = z
    .strictObject({ ...financeFields, counts: z.literal("1").optional() })
    .refine(boundedWindow)
    .parse(req.query);
  const summary: import("../src/domain/frontend-contract").SettlementSummary = {
    expected: 0,
    received: 0,
    outstanding: 0,
    discrepancies: 0,
    unverifiedReceipts: 0,
    pending: 0,
    settled: 0,
    upcoming: [],
    timeline: [],
  };
  const days = new Map<
    string,
    { date: string; expected: number; received: number; unverified: boolean }
  >();
  let cursor: string | undefined;
  let count = 0;
  do {
    const { page, nextCursor } = await collectionPage(
      identity(res),
      collections.settlements,
      { ...input, limit: 100, cursor },
      "settlement-summary",
    );
    count += page.length;
    if (count > 10000)
      throw Object.assign(
        new Error("Settlement range exceeds the supported limit"),
        { status: 413 },
      );
    for (const entry of page) {
      const row = parseStored(settlementRecord, entry.data);
      const day = days.get(row.expectedDate) ?? {
        date: row.expectedDate,
        expected: 0,
        received: 0,
        unverified: false,
      };
      day.expected += row.expectedAmount;
      summary.expected += row.expectedAmount;
      if (row.status === "Pending") {
        summary.pending++;
        summary.outstanding += row.expectedAmount;
        if (
          !counts &&
          row.expectedDate >= new Date().toISOString().slice(0, 10)
        )
          summary.upcoming.push({
            reference: row.reference,
            expectedDate: row.expectedDate,
            expectedAmount: row.expectedAmount,
          });
      } else {
        summary.settled++;
        if (row.receivedAmount === undefined) {
          summary.unverifiedReceipts++;
          day.unverified = true;
        } else {
          summary.received += row.receivedAmount;
          day.received += row.receivedAmount;
          if (row.receivedAmount !== row.expectedAmount)
            summary.discrepancies++;
        }
      }
      if (
        [
          summary.expected,
          summary.received,
          summary.outstanding,
          day.expected,
          day.received,
        ].some((value) => !Number.isSafeInteger(value))
      )
        throw new Error("Settlement totals exceed the supported amount range");
      if (!counts) days.set(day.date, day);
    }
    cursor = nextCursor ?? undefined;
  } while (cursor);
  if (counts) return send(res, summary);
  summary.upcoming.sort(
    (a, b) =>
      a.expectedDate.localeCompare(b.expectedDate) ||
      a.reference.localeCompare(b.reference),
  );
  summary.upcoming = summary.upcoming.slice(0, 3);
  summary.timeline = [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, expected, received, unverified }) => ({
      date,
      expected,
      received: unverified ? null : received,
    }));
  return send(res, summary);
});
frontendReadRouter.get("/bootstrap", (req, res) => {
  noQuery.parse(req.query);
  const id = identity(res);
  const role = parseStored(z.enum(["owner", "admin", "viewer"]), id.role);
  return send<FrontendBootstrap>(res, {
    tenantId: id.tenantId,
    role,
    mode: "live",
  });
});

frontendReadRouter.get("/records/:kind", async (req, res) => {
  const kind = collectionName.parse(req.params.kind);
  const input = recordsQuery.parse(req.query);
  const collection = collections[kind];
  if (input.sort && kind !== "orders")
    throw Object.assign(
      new Error("This collection does not support date sorting"),
      { status: 400 },
    );
  if (!("date" in collection) && (input.start || input.end))
    throw Object.assign(new Error("This collection has no date filter"), {
      status: 400,
    });
  const { page, nextCursor } = await collectionPage(
    identity(res),
    collection,
    input,
    kind,
  );
  const schema: z.ZodType = collection.schema;
  return send(
    res,
    page.map((row) => parseStored(schema, row.data)),
    nextCursor,
  );
});

frontendReadRouter.get("/finance", async (req, res) => {
  const { summary, ...input } = financeReadQuery.parse(req.query);
  const workspace = await loadFinancialWorkspace(identity(res), input, input);
  const filter = {
    ...input,
    marketplace: input.marketplace ?? "all",
    search: "",
  };
  const result = analytics(workspace, filter);
  const period: Omit<FrontendFinance, "daily" | "expenseBreakdown"> = {
    ...input,
    marketplace: input.marketplace ?? "all",
    orderCount: result.orderCount,
    units: result.units,
    sourceCoverage: "not_verified",
    totals: financialMetrics(
      result,
      Boolean(result.events.length || result.orders.length),
      result.missingCostLines,
    ),
  };
  if (summary)
    return send<FrontendFinance>(res, {
      ...period,
      daily: [],
      expenseBreakdown: [],
    });
  const byDate = new Map<string, FinancialEvent[]>();
  const byCategory = new Map<string, number>();
  const categories = new Map(
    workspace.expenses.map((expense) => [expense.id, expense.category]),
  );
  for (const event of result.events) {
    const events = byDate.get(event.date) ?? [];
    events.push(event);
    byDate.set(event.date, events);
    if (event.kind !== "expense") continue;
    const category = categories.get(event.id.slice(0, -11)) ?? "Uncategorized";
    const amount = (byCategory.get(category) ?? 0) + event.amount;
    if (!Number.isSafeInteger(amount))
      throw new Error("Expense category total exceeds integer range");
    byCategory.set(category, amount);
  }
  const costAt = createCostLookup(workspace.costPeriods);
  const orderDays = new Map<string, { units: number; missing: number }>();
  for (const order of result.orders) {
    const day = orderDays.get(order.date) ?? { units: 0, missing: 0 };
    day.units += order.units;
    if (!costAt(order.productId, order.currency, order.date)) day.missing++;
    orderDays.set(order.date, day);
  }
  const daily = [];
  for (
    let day = Date.parse(input.start);
    day <= Date.parse(input.end);
    day += 86_400_000
  ) {
    const date = new Date(day).toISOString().slice(0, 10);
    const events = byDate.get(date) ?? [];
    const orders = orderDays.get(date);
    daily.push({
      date,
      units: orders?.units ?? 0,
      ...financialMetrics(
        summarize(events, workspace.tenantId, input.currency),
        Boolean(events.length || orders),
        orders?.missing ?? 0,
      ),
    });
  }
  return send<FrontendFinance>(res, {
    ...period,
    daily,
    expenseBreakdown: [...byCategory]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, amount]) => ({ category, amount })),
  });
});

frontendReadRouter.get("/inventory/health", async (req, res) => {
  const input = inventoryHealthQuery.parse(req.query);
  const id = identity(res);
  const rows = await readRows<{ data: unknown }>(
    id.client,
    "products",
    id.tenantId,
    undefined,
    "data",
    {
      equals: {
        currency: input.currency,
        ...(input.marketplace && { marketplace: input.marketplace }),
      },
    },
  );
  const result: FrontendInventoryHealth = {
    total: rows.length,
    healthy: 0,
    low: 0,
    out: 0,
    unknown: 0,
    lowThreshold: 5,
    risks: [],
  };
  const samples: NonNullable<FrontendInventoryHealth["samples"]> = {
    out: [],
    low: [],
    healthy: [],
    unknown: [],
  };
  for (const { data } of rows) {
    const { id, name, sku, marketplace, stock, amazonMissing } = parseStored(
      inventoryRecord,
      data,
    );
    const band: InventoryBand =
      stock < 0 || amazonMissing?.includes("stock")
        ? "unknown"
        : stock === 0
          ? "out"
          : stock <= result.lowThreshold
            ? "low"
            : "healthy";
    result[band]++;
    const sample = { id, name, sku, marketplace, stock };
    if (samples[band].length < 4) samples[band].push(sample);
    if (band === "out" || band === "low") result.risks.push(sample);
  }
  result.risks.sort((a, b) => a.stock - b.stock || a.id.localeCompare(b.id));
  return send(res, { ...result, risks: result.risks.slice(0, 4), samples });
});

function rankProducts(
  items: ProductLeader[],
  value: (item: ProductLeader) => number | null,
  ascending = false,
) {
  return items
    .flatMap((item) => {
      const score = value(item);
      return score === null ? [] : [{ item, score }];
    })
    .sort(
      (a, b) =>
        (ascending ? a.score - b.score : b.score - a.score) ||
        a.item.product.id.localeCompare(b.item.product.id),
    )
    .slice(0, 5)
    .map(({ item }) => item);
}

frontendReadRouter.get("/finance/product-leaders", async (req, res) => {
  const { growth, ...input } = productLeadersQuery.parse(req.query);
  const id = identity(res);
  const filter = {
    ...input,
    marketplace: input.marketplace ?? "all",
    search: "",
  };
  const workspace = await loadFinancialWorkspace(id, input, input);
  const current = productAnalytics(workspace, filter)
    .filter((row) => row.orders.length || row.events.length)
    .map((row): ProductLeader => {
      const { netSales, netProfit, completeness } = financialMetrics(
        row,
        true,
        row.missingCostLines,
      );
      return {
        product: parseStored(productRecord, row.product),
        units: row.units,
        netSales,
        netProfit,
        completeness,
      };
    });
  const margin = (row: ProductLeader) =>
    row.netProfit !== null && row.netSales > 0
      ? row.netProfit / row.netSales
      : null;
  const rankings: Partial<
    Record<"units" | "netProfit" | "margin" | "growth", ProductLeader[]>
  > = {
    units: rankProducts(current, (row) => row.units),
    netProfit: rankProducts(current, (row) => row.netProfit),
    margin: rankProducts(current, margin),
  };
  if (growth) {
    const day = 86_400_000;
    const start = Date.parse(input.start);
    const previous = {
      ...input,
      start: new Date(2 * start - Date.parse(input.end) - day)
        .toISOString()
        .slice(0, 10),
      end: new Date(start - day).toISOString().slice(0, 10),
    };
    financeQuery.parse(previous);
    const earlier = await loadFinancialWorkspace(id, previous, previous);
    const baseline = new Map(
      productAnalytics(earlier, {
        ...filter,
        start: previous.start,
        end: previous.end,
      }).map(({ product, netSales }) => [product.id, netSales]),
    );
    rankings.growth = rankProducts(
      current.flatMap((row) => {
        const previous = baseline.get(row.product.id);
        return previous && previous > 0
          ? [
              {
                ...row,
                growth: {
                  previous,
                  rate: row.netSales / previous - 1,
                },
              },
            ]
          : [];
      }),
      (row) => row.growth?.rate ?? null,
    );
  }
  const leaders = rankProducts(current, (row) => row.netSales);
  const included = new Set(leaders.map(({ product }) => product.id));
  const rankedProducts = new Map<string, ProductLeader>();
  const rankOrder: NonNullable<FrontendProductLeaders["rankings"]> = {};
  for (const metric of ["units", "netProfit", "margin", "growth"] as const) {
    const rows = rankings[metric];
    if (!rows) continue;
    rankOrder[metric] = rows.map((row) => {
      if (!included.has(row.product.id) || row.growth)
        rankedProducts.set(row.product.id, row);
      return row.product.id;
    });
  }
  return send<FrontendProductLeaders>(res, {
    activeProducts: current.length,
    leaders,
    rankings: rankOrder,
    rankedProducts: [...rankedProducts.values()],
    attention: rankProducts(
      current,
      (row) =>
        row.netProfit !== null && row.netProfit < 0 ? row.netProfit : null,
      true,
    ),
  });
});

frontendReadRouter.get("/finance/products", async (req, res) => {
  const input = productFinanceQuery.parse(req.query);
  const id = identity(res);
  const { page, nextCursor } = await collectionPage(
    id,
    collections.products,
    {
      ...input,
      start: undefined,
      end: undefined,
    },
    JSON.stringify(["product-profit", input.start, input.end]),
  );
  const products = page.map((row) => parseStored(productForFinance, row.data));
  if (!products.length) return send(res, [], nextCursor);
  const workspace = await loadFinancialWorkspace(id, input, {
    ...input,
    products,
  });
  const metrics = productAnalytics(workspace, {
    ...input,
    marketplace: input.marketplace ?? "all",
    search: "",
  });
  return send<ProductProfitRow[]>(
    res,
    metrics.map((row) => ({
      product: parseStored(productRecord, row.product),
      orderCount: row.orderCount,
      units: row.units,
      ...financialMetrics(
        row,
        Boolean(row.orders.length || row.events.length),
        row.missingCostLines,
      ),
    })),
    nextCursor,
  );
});

frontendReadRouter.get("/status", async (req, res) => {
  noQuery.parse(req.query);
  const id = identity(res);
  const [recent, latest] = await Promise.all([
    id.client
      .from("sync_jobs")
      .select(
        "id,provider,status,created_at,started_at,finished_at,checkpoint_version:checkpoint->>version",
      )
      .eq("tenant_id", id.tenantId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(20),
    id.client
      .from("sync_jobs")
      .select("finished_at")
      .eq("tenant_id", id.tenantId)
      .eq("provider", "sp")
      .eq("status", "succeeded")
      .order("finished_at", { ascending: false, nullsFirst: false })
      .limit(1),
  ]);
  if (recent.error) throw recent.error;
  if (latest.error) throw latest.error;
  const jobs = parseStored(z.array(syncJobRow), recent.data).map((job) => {
    const resumable = job.checkpoint_version === "r40a";
    return {
      id: job.id,
      provider: job.provider,
      status: job.status,
      createdAt: job.created_at,
      startedAt: job.started_at,
      finishedAt: job.finished_at,
      execution: resumable ? ("resumable" as const) : ("legacy" as const),
      recovery:
        job.status === "running" || job.status === "queued"
          ? resumable
            ? ("checkpointed" as const)
            : job.status === "running"
              ? ("operator_review_if_interrupted" as const)
              : null
          : null,
    };
  });
  const last = parseStored(
    z.array(z.object({ finished_at: syncJobRow.shape.finished_at })),
    latest.data,
  )[0];
  return send<FrontendSyncStatus>(res, {
    jobs,
    asOfLastSuccess: last?.finished_at ?? null,
  });
});

frontendReadRouter.get("/recommendations", async (req, res) => {
  noQuery.parse(req.query);
  if (
    process.env.SELLERPIECE_R3_ENABLED !== "true" ||
    process.env.SELLERPIECE_R33_ENABLED !== "true"
  )
    return send<FrontendRecommendations>(res, { enabled: false, jobs: [] });
  const id = identity(res);
  const result = await serviceClient().rpc("recommendation_job_status", {
    p_tenant: id.tenantId,
    p_actor: id.userId,
    p_id: null,
  });
  if (result.error) {
    if (
      result.error.code === "42501" ||
      /access denied/i.test(result.error.message)
    )
      throw Object.assign(new Error("Recommendation access denied"), {
        status: 403,
      });
    throw Object.assign(new Error("Recommendation data unavailable"), {
      status: 503,
    });
  }
  return send<FrontendRecommendations>(res, {
    enabled: true,
    jobs: parseStored(z.array(recommendationJob), result.data),
  });
});

frontendReadRouter.use((_req, res) => sendFrontendError(res, { status: 404 }));
