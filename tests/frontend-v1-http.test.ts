import type {
  FrontendRecordMap,
  FrontendResponse,
  ProductProfitRow,
} from "../src/domain/frontend-contract";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Request } from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  client: undefined as SupabaseClient | undefined,
}));

vi.mock("../server/platform-observability", async (original) => ({
  ...(await original<object>()),
  observeRequests: (_request: unknown, _response: unknown, next: () => void) =>
    next(),
}));

vi.mock("../server/supabase", async (original) => ({
  ...(await original<object>()),
  authenticate: async (request: Request) => {
    const tenantId = request.get("x-test-verified-tenant");
    if (!tenantId)
      throw Object.assign(new Error("Synthetic session required"), {
        status: 401,
      });
    return {
      client: auth.client,
      tenantId,
      userId: "synthetic-viewer",
      role: "viewer",
    };
  },
  serviceClient: () => {
    throw new Error("This contract must use tenant-scoped reads");
  },
}));

import { createApp } from "../server/app";

const tenant = "tenant-synthetic-a";
const timestamp = "2026-11-20T12:30:00.000Z";
const lastAmazonSuccess = "2026-11-18T10:00:00.000Z";
const product = {
  id: "product-synthetic-1",
  sku: "sku-synthetic-1",
  asin: "asin-synthetic-1",
  name: "Synthetic product",
  marketplace: "IN",
  currency: "INR",
  price: 6_250,
  category: "Synthetic category",
  color: "Blue",
  cost: 0,
  stock: 1,
  inbound: 0,
  leadDays: 3,
  safetyDays: 1,
  tags: [],
  group: "Synthetic group",
};
const syntheticOrders = ["a", "b"].map((suffix) => ({
  id: "order-" + suffix,
  productId: product.id,
  date: "2026-11-20",
  marketplace: "IN",
  currency: "INR",
  units: 2,
  sales: 12_500,
  status: "Shipped",
}));
const financeEvents = (
  [
    ["sale", 25_000],
    ["fees", 1_000],
    ["refund", 500],
    ["reimbursement", 100],
  ] as const
).map(([kind, amount]) => ({
  id: "event-" + kind,
  tenantId: tenant,
  marketplace: "IN",
  currency: "INR",
  date: "2026-11-20",
  productId: product.id,
  kind,
  amount,
  status: "actual",
  componentKey: "component-" + kind,
  source: "synthetic-amazon",
}));
const additionalReimbursements = [
  { ...financeEvents[3], id: "replaced", amount: 190, status: "estimated" },
  {
    ...financeEvents[3],
    id: "adjustment",
    componentKey: "reimbursement-adjustment",
    amount: -25,
  },
];
let mixedReimbursements = false;
const sourceFinanceEvents = () =>
  mixedReimbursements
    ? [...financeEvents, ...additionalReimbursements]
    : financeEvents;
const expense = {
  id: "expense-synthetic-1",
  name: "Synthetic storage expense",
  category: "Storage",
  amount: 250,
  marketplace: "IN",
  currency: "INR",
  date: "2026-11-20",
  productId: product.id,
  recurrence: "Once",
};
const seen: {
  resource: string;
  query: URLSearchParams;
  prefer: string | null;
}[] = [];
const safeMeta = { asOf: expect.any(String), source: "live" };
let root: string;
let server: Server;
let zeroHasReview = false;
let priorProductFixture = false;
let inventoryRows: "example" | "over-limit" | undefined;

beforeAll(async () => {
  vi.stubEnv("APP_MODE", "live");
  vi.stubEnv("SUPABASE_URL", undefined);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
  auth.client = createClient("http://127.0.0.1:1", "synthetic-test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const resource = url.pathname.replace("/rest/v1/", "");
        const query = url.searchParams;
        seen.push({
          resource,
          query,
          prefer: new Headers(init?.headers).get("prefer"),
        });
        expect(query.get("tenant_id")).toBe("eq." + tenant);
        if (resource === "settlements") {
          const rows = Array.from({ length: 101 }, (_, index) => {
            const id = `settlement-${String(index).padStart(3, "0")}`;
            return {
              id,
              data: {
                id,
                reference: id,
                marketplace: "IN",
                currency: "INR",
                periodStart: "2026-11-01",
                periodEnd: "2026-11-14",
                expectedDate: "2026-11-20",
                expectedAmount: 5000,
                status: index === 100 ? "Pending" : "Received",
                ...(index < 99
                  ? { receivedAmount: index === 0 ? 4900 : 5000 }
                  : {}),
              },
            };
          });
          return Response.json(query.has("or") ? rows.slice(100) : rows);
        }
        if (resource === "orders") {
          const previous =
            priorProductFixture &&
            query.getAll("order_date").includes("gte.2026-11-18");
          const matching = previous
            ? syntheticOrders.map((row) => ({ ...row, date: "2026-11-18" }))
            : syntheticOrders;
          const rows = query.has("or") ? matching.slice(1) : matching;
          return Response.json(
            rows.map((data) => ({
              id: data.id,
              marketplace: data.marketplace,
              order_date: data.date,
              data: {
                ...data,
                privateMarker: "strip-uncontracted-order-field",
              },
            })),
          );
        }
        if (resource === "products") {
          if (inventoryRows) {
            expect(query.get("currency")).toBe("eq.INR");
            expect(query.get("marketplace")).toBe("eq.IN");
            if (inventoryRows === "over-limit") {
              const offset = Number(query.get("offset"));
              const count = Math.min(
                Number(query.get("limit")),
                10001 - offset,
              );
              return Response.json(
                Array.from({ length: count }, (_, index) => ({
                  data: { ...product, id: String(offset + index) },
                })),
              );
            }
            return Response.json([
              { data: { ...product, id: "a", stock: 3 } },
              {
                data: {
                  ...product,
                  id: "b",
                  stock: 0,
                  amazonMissing: ["stock"],
                },
              },
              { data: { ...product, id: "c", stock: 30 } },
              { data: { ...product, id: "z", stock: 0 } },
            ]);
          }
          const rows =
            query.get("select") === "id,data"
              ? [product, { ...product, id: "product-synthetic-2" }]
              : [product];
          return Response.json(rows.map((data) => ({ id: data.id, data })));
        }
        if (resource === "financial_events") {
          expect(query.get("kind")).toBe("eq.reimbursement");
          expect(query.get("currency")).toBe("eq.INR");
          expect(query.get("marketplace")).toBe("eq.IN");
          expect(query.getAll("event_date")).toEqual([
            "gte.2026-11-20",
            "lte.2026-11-21",
          ]);
          return Response.json(
            sourceFinanceEvents()
              .filter(({ kind }) => kind === "reimbursement")
              .map((data) => ({
                id: data.id,
                marketplace: data.marketplace,
                source: data.source,
                data,
              })),
          );
        }
        if (resource === "rpc/financial_window") {
          const args = JSON.parse(String(init?.body));
          const previous = priorProductFixture && args.p_start === "2026-11-18";
          expect(args).toEqual({
            p_tenant: tenant,
            p_start: previous ? "2026-11-18" : "2026-11-20",
            p_end: previous ? "2026-11-19" : "2026-11-21",
          });
          return Response.json(
            sourceFinanceEvents().map((data) => ({
              data: previous ? { ...data, date: "2026-11-18" } : data,
            })),
          );
        }
        if (resource === "expenses") return Response.json([{ data: expense }]);
        if (resource === "cost_history") {
          expect(query.get("select")).toBe("*");
          return Response.json([
            {
              product_id: product.id,
              effective_date: "2026-11-01",
              unit_cost: 0,
              currency: "INR",
              ...(zeroHasReview ? { zero_reviewed_at: timestamp } : {}),
            },
          ]);
        }
        if (resource === "sync_jobs") {
          if (query.get("status") === "eq.succeeded")
            return Response.json([{ finished_at: lastAmazonSuccess }]);
          return Response.json([
            {
              id: "d047471c-11c7-4c87-8c44-ffeed1de7142",
              provider: "ads",
              status: "running",
              created_at: timestamp,
              started_at: timestamp,
              finished_at: null,
              checkpoint: { profileId: "strip-private-legacy-checkpoint" },
              error_code: "strip-private-worker-diagnostic",
            },
            {
              id: "90c8251d-6618-4f5a-b907-8951544985ba",
              provider: "sp",
              status: "running",
              created_at: timestamp,
              started_at: timestamp,
              finished_at: null,
              checkpoint_version: "r40a",
              checkpoint: {
                version: "r40a",
                continuation: "strip-provider-cursor",
              },
            },
          ]);
        }
        throw new Error("Unexpected synthetic storage request for " + resource);
      },
    },
  });
  server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  root = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});

beforeEach(() => {
  seen.length = 0;
  zeroHasReview = false;
  priorProductFixture = false;
  inventoryRows = undefined;
  mixedReimbursements = false;
});

afterAll(async () => {
  if (server)
    await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

function read(path: string, workspace: string | null = tenant) {
  return fetch(root + "/api/live/frontend/v1" + path, {
    headers: workspace ? { "x-test-verified-tenant": workspace } : undefined,
  });
}

it("ranks recorded inventory risks across the scoped catalog and preserves unknown quantity", async () => {
  inventoryRows = "example";
  const response = await read("/inventory/health?currency=INR&marketplace=IN");
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({
    total: 4,
    healthy: 1,
    low: 1,
    out: 1,
    unknown: 1,
    lowThreshold: 5,
    risks: [
      { id: "z", stock: 0 },
      { id: "a", stock: 3 },
    ],
  });
  expect((await read("/inventory/health?currency=INR", null)).status).toBe(401);
  expect(
    (await read("/inventory/health?currency=INR&tenantId=other")).status,
  ).toBe(400);
});

it("rejects oversized aggregate inventory instead of returning partial totals", async () => {
  inventoryRows = "over-limit";
  const response = await read("/inventory/health?currency=INR&marketplace=IN");
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({
    error: { code: "RANGE_TOO_LARGE" },
  });
  expect(seen).toHaveLength(11);
});

it("returns leaders from all products with recorded activity even when net profit is unknown", async () => {
  const response = await read(
    "/finance/product-leaders?start=2026-11-20&end=2026-11-21&currency=INR&marketplace=IN",
  );
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({
    activeProducts: 1,
    rankings: {
      netProfit: [],
      margin: [],
      units: [product.id],
    },
    attention: [],
    leaders: [
      {
        product: { id: product.id },
        netSales: 24_500,
        units: 4,
        netProfit: null,
        completeness: "missing_cost",
      },
    ],
  });
  expect(
    (
      await read(
        "/finance/product-leaders?start=2024-01-01&end=2026-11-21&currency=INR",
      )
    ).status,
  ).toBe(400);
});

it("summarizes all scoped settlements across cursor boundaries and counts missing receipts separately", async () => {
  const response = await read(
    "/settlements/summary?start=2026-11-01&end=2026-11-30&currency=INR&marketplace=IN",
  );
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({
    expected: 505000,
    received: 494900,
    outstanding: 5000,
    discrepancies: 1,
    unverifiedReceipts: 1,
    pending: 1,
    settled: 100,
    timeline: [{ date: "2026-11-20", expected: 505000, received: null }],
  });
  expect(seen).toHaveLength(2);
  expect(seen[1].query.get("or")).toContain("settlement-099");
  expect(seen[0].query.get("data->>currency")).toBe("eq.INR");
});

it("applies identifier search before the order cursor and rejects unsupported filter syntax", async () => {
  const response = await read("/records/orders?q=ORDER-123&limit=1");
  expect(response.status).toBe(200);
  expect(seen[0].query.get("data->>amazonOrderId")).toBe("ilike.%ORDER-123%");
  expect((await read("/records/orders?q=a%2Cb")).status).toBe(400);
});

it("returns a lean authenticated startup contract without fetching workspace data", async () => {
  const response = await read("/bootstrap");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    data: { tenantId: tenant, role: "viewer", mode: "live" },
    meta: safeMeta,
  });
  expect(seen).toEqual([]);
});

it("returns only contracted order data and continues on stable tenant-scoped keys", async () => {
  const filter = "limit=1&marketplace=IN&start=2026-11-01&end=2026-11-30";
  const response = await read("/records/orders?" + filter);
  expect(response.status).toBe(200);
  const page = await response.json();
  expect(page).toEqual({
    data: syntheticOrders.slice(0, 1),
    meta: { ...safeMeta, nextCursor: expect.any(String) },
  });

  const continuation =
    "/records/orders?" +
    filter +
    "&cursor=" +
    encodeURIComponent(page.meta.nextCursor);
  const foreign = await read(continuation, "tenant-synthetic-b");
  expect(foreign.status).toBe(400);
  const changedWindow = await read(
    continuation.replace("2026-11-30", "2026-11-29"),
  );
  expect(changedWindow.status).toBe(400);
  expect(seen).toHaveLength(1);

  const second = await read(continuation);
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({
    data: syntheticOrders.slice(1),
    meta: { ...safeMeta, nextCursor: null },
  });
  expect(seen.map((request) => request.resource)).toEqual(["orders", "orders"]);
  for (const { query, prefer } of seen) {
    expect(prefer ?? "").not.toContain("count=");
    expect(query.get("offset")).toBeNull();
    expect(query.get("limit")).toBe("2");
    expect(query.get("order")).toBe("marketplace.asc,id.asc");
    expect(query.get("marketplace")).toBe("eq.IN");
    expect(query.getAll("order_date")).toEqual([
      "gte.2026-11-01",
      "lte.2026-11-30",
    ]);
  }
  expect(seen[1].query.get("or")).toContain('id.gt."order-a"');
});

it("returns machine-readable validation and session errors without database reads", async () => {
  const invalid = await read("/records/orders?limit=101");
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toEqual({
    error: { code: "INVALID_REQUEST", message: expect.any(String) },
  });
  const signedOut = await read("/bootstrap", null);
  expect(signedOut.status).toBe(401);
  expect(await signedOut.json()).toEqual({
    error: { code: "UNAUTHENTICATED", message: expect.any(String) },
  });
  expect(seen).toEqual([]);
});

it("reports safe recovery status without returning private checkpoints or worker errors", async () => {
  const response = await read("/status");
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toEqual({
    data: {
      jobs: [
        {
          id: "d047471c-11c7-4c87-8c44-ffeed1de7142",
          provider: "ads",
          status: "running",
          createdAt: timestamp,
          startedAt: timestamp,
          finishedAt: null,
          execution: "legacy",
          recovery: "operator_review_if_interrupted",
        },
        {
          id: "90c8251d-6618-4f5a-b907-8951544985ba",
          provider: "sp",
          status: "running",
          createdAt: timestamp,
          startedAt: timestamp,
          finishedAt: null,
          execution: "resumable",
          recovery: "checkpointed",
        },
      ],
      asOfLastSuccess: lastAmazonSuccess,
    },
    meta: safeMeta,
  });
  expect(seen).toHaveLength(2);
  const latest = seen.find(
    ({ query }) => query.get("status") === "eq.succeeded",
  );
  expect(latest?.query.get("provider")).toBe("eq.sp");
  expect(latest?.query.get("limit")).toBe("1");
  const recent = seen.find(({ query }) => !query.has("status"));
  expect(recent?.query.get("select")).toContain(
    "checkpoint_version:checkpoint->>version",
  );
  for (const { resource, query } of seen) {
    expect(resource).toBe("sync_jobs");
    const select = query.get("select") ?? "";
    expect(select.split(",")).not.toContain("checkpoint");
    expect(select).not.toContain("error_code");
  }
});

const financialFilters =
  "start=2026-11-20&end=2026-11-21&currency=INR&marketplace=IN";

it("ties the reimbursement summary and product detail to the same scoped source record", async () => {
  const summary = await (await read("/finance?" + financialFilters)).json();
  const ledger: FrontendResponse<FrontendRecordMap["reimbursements"][]> =
    await (await read("/records/reimbursements?" + financialFilters)).json();
  const products: FrontendResponse<ProductProfitRow[]> = await (
    await read("/finance/products?" + financialFilters)
  ).json();
  expect(ledger.data).toMatchObject([
    {
      status: "actual",
      amount: 100,
      productId: product.id,
      currency: "INR",
      marketplace: "IN",
    },
  ]);
  expect(summary.data.totals.reimbursement).toBe(
    ledger.data.reduce((total, row) => total + row.amount, 0),
  );
  expect(
    products.data.find((row) => row.product.id === product.id),
  ).toMatchObject({ reimbursement: 100, netProfit: null, missingCostLines: 2 });
});

it("uses the actual reimbursement and retains signed adjustments when the raw ledger also contains the estimate", async () => {
  mixedReimbursements = true;
  const summary = await (await read("/finance?" + financialFilters)).json();
  const ledger: FrontendResponse<FrontendRecordMap["reimbursements"][]> =
    await (await read("/records/reimbursements?" + financialFilters)).json();
  expect(ledger.data.map(({ amount }) => amount)).toEqual([100, 190, -25]);
  expect(summary.data.totals.reimbursement).toBe(75);
});
it("searches the stock collection within marketplace and currency without turning page sorting into global sorting", async () => {
  const response = await read(
    "/records/inventory?currency=INR&marketplace=IN&q=sku-synthetic-1&limit=1",
  );
  expect(response.status).toBe(200);
  const { data, meta } = await response.json();
  expect(data).toHaveLength(1);
  expect(meta.nextCursor).toEqual(expect.any(String));
  const query = seen.find(({ resource }) => resource === "products")!.query;
  expect(query.get("or")).toContain("data->>sku.ilike.*sku-synthetic-1*");
  expect(query.get("tenant_id")).toBe("eq." + tenant);
  expect(query.get("order")).toBe("id.asc");
  expect((await read("/records/inventory?sort=date-asc")).status).toBe(400);
});
it("uses bounded tenant financial sources, masks unknown costs, and distinguishes zero reviewed COGS", async () => {
  const response = await read("/finance?" + financialFilters);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    data: {
      currency: "INR",
      marketplace: "IN",
      sourceCoverage: "not_verified",
      orderCount: 2,
      units: 4,
      totals: {
        sales: 25_000,
        amazonFees: 1_000,
        refunds: 500,
        reimbursement: 100,
        expenses: 250,
        netProfit: null,
        completeness: "missing_cost",
        missingCostLines: 2,
      },
      daily: [
        {
          date: "2026-11-20",
          units: 4,
          completeness: "missing_cost",
          netProfit: null,
        },
        {
          date: "2026-11-21",
          units: 0,
          completeness: "no_activity",
          netProfit: null,
        },
      ],
      expenseBreakdown: [{ category: "Storage", amount: 250 }],
    },
    meta: safeMeta,
  });
  expect(seen.map(({ resource }) => resource).sort()).toEqual([
    "cost_history",
    "expenses",
    "orders",
    "products",
    "rpc/financial_window",
  ]);
  for (const { resource, query } of seen) {
    expect(
      query.get(resource === "expenses" ? "data->>currency" : "currency"),
    ).toBe("eq.INR");
    if (resource !== "cost_history")
      expect(
        query.get(
          resource === "expenses" ? "data->>marketplace" : "marketplace",
        ),
      ).toBe("eq.IN");
  }
  expect(
    seen
      .find(({ resource }) => resource === "expenses")
      ?.query.get("data->>date"),
  ).toBe("lte.2026-11-21");
  expect(
    seen
      .find(({ resource }) => resource === "cost_history")
      ?.query.get("effective_date"),
  ).toBe("lte.2026-11-21");

  zeroHasReview = true;
  const reviewed = await read("/finance?" + financialFilters);
  expect(reviewed.status).toBe(200);
  expect(await reviewed.json()).toMatchObject({
    data: {
      totals: {
        completeness: "complete",
        missingCostLines: 0,
        cogs: 0,
        netProfit: 23_350,
      },
      daily: [
        { date: "2026-11-20", completeness: "complete", netProfit: 23_350 },
        { date: "2026-11-21", completeness: "no_activity", netProfit: null },
      ],
    },
  });
});

it("hydrates product profitability only for the requested catalog page", async () => {
  const response = await read(
    "/finance/products?" + financialFilters + "&limit=1",
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    data: [
      {
        product: { id: product.id, name: product.name },
        completeness: "missing_cost",
        missingCostLines: 2,
        netProfit: null,
      },
    ],
    meta: { ...safeMeta, nextCursor: expect.any(String) },
  });
  expect(seen.filter(({ resource }) => resource === "products")).toHaveLength(
    1,
  );
  const scoped = seen.filter(({ resource }) => resource !== "products");
  expect(scoped).toHaveLength(4);
  for (const { resource, query } of scoped) {
    const relation =
      resource === "cost_history" ? "product_id" : "data->>productId";
    expect(query.get(relation)).toBe("in.(" + product.id + ")");
  }
});

it("sorts the whole order collection by date with stable, direction-bound cursors", async () => {
  const filter = "currency=INR&marketplace=IN&limit=1";
  const first = await read("/records/orders?" + filter + "&sort=date-desc");
  expect(first.status).toBe(200);
  const { meta } = await first.json();
  expect(meta.nextCursor).toEqual(expect.any(String));
  expect(seen.at(-1)?.query.get("order")).toBe(
    "order_date.desc,marketplace.asc,id.asc",
  );
  const cursor = "&cursor=" + encodeURIComponent(meta.nextCursor);
  const second = await read(
    "/records/orders?" + filter + "&sort=date-desc" + cursor,
  );
  expect(second.status).toBe(200);
  expect(
    (await second.json()).data.map(({ id }: { id: string }) => id),
  ).toEqual(["order-b"]);
  expect(seen.at(-1)?.query.get("or")).toContain('order_date.lt."2026-11-20"');
  expect(seen.at(-1)?.query.get("or")).toContain(
    'order_date.eq."2026-11-20",marketplace.eq."IN",id.gt."order-a"',
  );
  expect(
    (await read("/records/orders?" + filter + "&sort=date-asc" + cursor))
      .status,
  ).toBe(400);
  expect((await read("/records/products?sort=date-desc")).status).toBe(400);
  expect(
    (await read("/records/orders?" + filter + "&sort=date-asc")).status,
  ).toBe(200);
  expect(seen.at(-1)?.query.get("order")).toBe(
    "order_date.asc,marketplace.asc,id.asc",
  );
});

it("serves finance comparison totals without daily or categorical payloads", async () => {
  const query = "start=2026-11-20&end=2026-11-21&currency=INR&marketplace=IN";
  const detailed = await read("/finance?" + query);
  const summary = await read("/finance?" + query + "&summary=1");
  const full = (await detailed.json()).data;
  expect(summary.status).toBe(200);
  expect((await summary.json()).data).toEqual({
    ...full,
    daily: [],
    expenseBreakdown: [],
  });
  expect((await read("/finance?" + query + "&summary=2")).status).toBe(400);
});

it("only reads a previous product window when revenue growth is requested", async () => {
  const path =
    "/finance/product-leaders?start=2026-11-20&end=2026-11-21&currency=INR&marketplace=IN";
  const base = await read(path);
  expect((await base.json()).data.rankings).not.toHaveProperty("growth");
  const before = seen.length;
  priorProductFixture = true;
  const response = await read(path + "&growth=1");
  expect(response.status).toBe(200);
  const growth = (await response.json()).data;
  expect(growth.rankings.growth).toEqual([product.id]);
  expect(growth.rankedProducts).toEqual([
    expect.objectContaining({
      product: expect.objectContaining({ id: product.id }),
      growth: { previous: 24500, rate: 0 },
    }),
  ]);
  const orderQueries = seen
    .slice(before)
    .filter(({ resource }) => resource === "orders");
  expect(orderQueries).toHaveLength(2);
  expect(orderQueries[1].query.getAll("order_date")).toEqual([
    "gte.2026-11-18",
    "lte.2026-11-19",
  ]);
});

it("omits settlement chart detail for count-only consumers", async () => {
  const query = "start=2026-11-01&end=2026-11-30&currency=INR&marketplace=IN";
  const detailed = await read("/settlements/summary?" + query);
  const counted = await read("/settlements/summary?" + query + "&counts=1");
  expect(counted.status).toBe(200);
  expect((await counted.json()).data).toEqual({
    ...(await detailed.json()).data,
    timeline: [],
    upcoming: [],
  });
});
