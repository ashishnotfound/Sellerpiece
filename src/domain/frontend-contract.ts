import { z } from "zod";

export const currencyCode = z.enum(["INR", "USD"]);
export const marketCode = z.enum(["IN", "US"]);
export const orderDateSort = z.enum(["date-desc", "date-asc"]);
export type OrderDateSort = z.infer<typeof orderDateSort>;
const minor = z.number().int();
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });

export const productRecord = z.object({
  id: z.string(),
  sku: z.string(),
  asin: z.string(),
  name: z.string(),
  marketplace: marketCode,
  currency: currencyCode,
  price: minor,
});
const observation = z.object({
  quantity: z.number().int().nonnegative(),
  observedAt: timestamp,
});
export const inventoryRecord = productRecord.extend({
  stock: z.number().int(),
  inbound: z.number().int(),
  amazonMissing: z.array(z.string()).optional(),
  amazonObservedAt: timestamp.optional(),
  amazonFbm: observation.optional(),
  amazonFba: observation.optional(),
  amazonFbaInbound: observation.optional(),
});
export const orderRecord = z.object({
  id: z.string(),
  productId: z.string(),
  date,
  marketplace: marketCode,
  currency: currencyCode,
  units: z.number().int(),
  sales: minor,
  status: z.enum(["Shipped", "Pending", "Refunded", "Cancelled"]),
  fulfillment: z.enum(["FBA", "Easy Ship", "FBM", "Unknown"]).optional(),
  payment: z.enum(["Prepaid", "COD", "Unknown"]).optional(),
  amazonOrderId: z.string().optional(),
});
export const ledgerRecord = z.object({
  id: z.string(),
  date,
  marketplace: marketCode,
  currency: currencyCode,
  kind: z.enum([
    "sale",
    "discount",
    "refund",
    "fees",
    "cogs",
    "advertising",
    "shipping",
    "tax",
    "expense",
    "reimbursement",
  ]),
  amount: minor,
  status: z.enum(["estimated", "actual"]),
  source: z.string(),
  productId: z.string().optional(),
  orderId: z.string().optional(),
});
export const expenseRecord = z.object({
  id: z.string(),
  name: z.string(),
  amount: minor,
  currency: currencyCode,
  marketplace: marketCode,
  date,
  recurrence: z.enum(["Once", "Monthly"]),
  category: z.string(),
  endDate: date.optional(),
  productId: z.string().optional(),
});
export const settlementRecord = z.object({
  id: z.string(),
  reference: z.string(),
  currency: currencyCode,
  marketplace: marketCode,
  periodStart: date,
  periodEnd: date,
  expectedDate: date,
  expectedAmount: minor,
  status: z.enum(["Pending", "Received"]),
  receivedDate: date.optional(),
  receivedAmount: minor.optional(),
});

export type SettlementSummary = {
  expected: number;
  received: number;
  outstanding: number;
  discrepancies: number;
  unverifiedReceipts: number;
  pending: number;
  settled: number;
  upcoming: {
    reference: string;
    expectedDate: string;
    expectedAmount: number;
  }[];
  timeline: { date: string; expected: number; received: number | null }[];
};

export const syncJobRow = z.object({
  id: z.string(),
  provider: z.string(),
  status: z.enum(["queued", "running", "succeeded", "failed"]),
  created_at: timestamp,
  started_at: timestamp.nullable(),
  finished_at: timestamp.nullable(),
  checkpoint_version: z.string().nullable().optional(),
});
export const recommendationJob = z.object({
  id: z.string(),
  state: z.enum([
    "queued",
    "processing",
    "retry_wait",
    "completed",
    "cancelled",
    "failed",
  ]),
  total: z.number().int(),
  processed: z.number().int(),
  recommended: z.number().int(),
  held: z.number().int(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export type FrontendMeta = {
  asOf: string;
  source: "live";
  nextCursor?: string | null;
};
export type FrontendResponse<T> = { data: T; meta: FrontendMeta };
export type FrontendError = {
  error: {
    code:
      | "INVALID_REQUEST"
      | "UNAUTHENTICATED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "WORKSPACE_CHANGED"
      | "RANGE_TOO_LARGE"
      | "RATE_LIMITED"
      | "UNAVAILABLE"
      | "INTERNAL_ERROR";
    message: string;
  };
};

export type FinancialCompleteness =
  "no_activity" | "missing_cost" | "estimated" | "complete";

export type FrontendRecordMap = {
  products: z.infer<typeof productRecord>;
  inventory: z.infer<typeof inventoryRecord>;
  orders: z.infer<typeof orderRecord>;
  ledger: z.infer<typeof ledgerRecord>;
  fees: z.infer<typeof ledgerRecord>;
  refunds: z.infer<typeof ledgerRecord>;
  reimbursements: z.infer<typeof ledgerRecord>;
  expenses: z.infer<typeof expenseRecord>;
  settlements: z.infer<typeof settlementRecord>;
};
export type FrontendBootstrap = {
  tenantId: string;
  role: "owner" | "admin" | "viewer";
  mode: "live";
};
export type FinancialMetrics = {
  sales: number;
  netSales: number;
  discounts: number;
  refunds: number;
  amazonFees: number;
  reimbursement: number;
  expenses: number;
  advertising: number;
  shipping: number;
  taxes: number;
  cogs: number;
  payout: number;
  netProfit: number | null;
  completeness: FinancialCompleteness;
  missingCostLines: number;
};
export type FrontendFinance = {
  start: string;
  end: string;
  currency: z.infer<typeof currencyCode>;
  marketplace: "all" | z.infer<typeof marketCode>;
  orderCount: number;
  units: number;
  sourceCoverage: "not_verified";
  totals: FinancialMetrics;
  daily: (FinancialMetrics & { date: string; units: number })[];
  expenseBreakdown: { category: string; amount: number }[];
};
export type ProductProfitRow = FinancialMetrics & {
  product: FrontendRecordMap["products"];
  orderCount: number;
  units: number;
};
export const productRankingOptions = [
  "netSales",
  "netProfit",
  "margin",
  "units",
  "growth",
] as const;
export type ProductRankingMetric = (typeof productRankingOptions)[number];
export type ProductLeader = Pick<
  ProductProfitRow,
  "product" | "netSales" | "netProfit" | "units" | "completeness"
> & {
  growth?: { previous: number; rate: number };
};
export type FrontendProductLeaders = {
  activeProducts: number;
  leaders: ProductLeader[];
  rankings?: Partial<
    Record<Exclude<ProductRankingMetric, "netSales">, string[]>
  >;
  rankedProducts?: ProductLeader[];
  attention?: ProductLeader[];
};

export const inventoryBands = ["out", "low", "healthy", "unknown"] as const;
export type InventoryBand = (typeof inventoryBands)[number];
export type InventorySample = Pick<
  FrontendRecordMap["inventory"],
  "id" | "name" | "sku" | "marketplace" | "stock"
>;
export type FrontendInventoryHealth = {
  total: number;
  healthy: number;
  low: number;
  out: number;
  unknown: number;
  lowThreshold: number;
  risks: InventorySample[];
  samples?: Record<InventoryBand, InventorySample[]>;
};
export type FrontendSyncStatus = {
  jobs: {
    id: string;
    provider: string;
    status: z.infer<typeof syncJobRow>["status"];
    createdAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    execution: "legacy" | "resumable";
    recovery: "checkpointed" | "operator_review_if_interrupted" | null;
  }[];
  asOfLastSuccess: string | null;
};
export type FrontendRecommendations = {
  enabled: boolean;
  jobs: z.infer<typeof recommendationJob>[];
};
