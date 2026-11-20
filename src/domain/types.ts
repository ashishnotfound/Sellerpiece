export type Currency = "INR" | "USD";
export type EventKind =
  | "sale"
  | "discount"
  | "refund"
  | "fees"
  | "cogs"
  | "advertising"
  | "shipping"
  | "tax"
  | "expense"
  | "reimbursement";
export type FinancialEvent = {
  id: string;
  tenantId: string;
  marketplace: string;
  currency: Currency;
  date: string;
  kind: EventKind;
  amount: number;
  productId?: string;
  orderId?: string;
  status: "estimated" | "actual";
  componentKey: string;
  source: string;
};
export type AmazonInventoryObservation = {
  quantity: number;
  source: "listings-fulfillmentAvailability" | "fba-inventory";
  channel: "DEFAULT" | "AMAZON";
  sellerId: string;
  marketplace: string;
  marketplaceId: string;
  sku: string;
  asin?: string;
  endpoint: string;
  observedAt: string;
  requestId: string | null;
};
export type Product = {
  amazonFbm?: AmazonInventoryObservation;
  amazonFba?: AmazonInventoryObservation;
  amazonFbaInbound?: AmazonInventoryObservation;
  amazonMissing?: string[];
  amazonObservedAt?: string;
  repricerInputRevision?: number;
  id: string;
  sku: string;
  asin: string;
  name: string;
  category: string;
  color: string;
  marketplace: string;
  currency: Currency;
  price: number;
  cost: number;
  stock: number;
  inbound: number;
  leadDays: number;
  safetyDays: number;
  tags: string[];
  group: string;
};
export type Order = {
  id: string;
  productId: string;
  date: string;
  marketplace: string;
  currency: Currency;
  units: number;
  sales: number;
  status: "Shipped" | "Pending" | "Refunded" | "Cancelled";
  fulfillment: "FBA" | "Easy Ship" | "FBM" | "Unknown";
  payment: "Prepaid" | "COD" | "Unknown";
};
export type Expense = {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  marketplace: string;
  date: string;
  recurrence: "Once" | "Monthly";
  category: string;
  endDate?: string;
  productId?: string;
};
export type Campaign = {
  id: string;
  name: string;
  marketplace: string;
  currency: Currency;
  status: "Active" | "Paused";
  type: string;
  productId: string;
  daily: {
    date: string;
    spend: number;
    sales: number;
    clicks: number;
    impressions: number;
    orders: number;
  }[];
};
export type PurchaseOrder = {
  id: string;
  productId: string;
  quantity: number;
  created: string;
  expected: string;
  status: "Draft" | "Ordered" | "Received";
};
export type Workspace = {
  automationV3?: import("./automation-v3").AutomationVersions;
  repricerAccount?: { sellerId: string; marketplace: string; revision: string };
  loadedPeriod?: { start: string; end: string };
  automation?: import("./automation-types").AutomationState;
  version: 1;
  mode: "fixture" | "live";
  tenantId: string;
  products: Product[];
  orders: Order[];
  events: FinancialEvent[];
  expenses: Expense[];
  campaigns: Campaign[];
  purchaseOrders: PurchaseOrder[];
  cashEntries?: CashEntry[];
  settlements?: Settlement[];
  savedReports?: SavedReport[];
  costPeriods?: {
    productId: string;
    date: string;
    cost: number;
    currency: Currency;
    reviewedZero?: boolean;
  }[];
  preferences: {
    businessName: string;
    lowStockDays: number;
    timezone: string;
    currency?: Currency;
    country?: string;
  };
  dismissedAlerts: string[];
  updatedAt: string | null;
  quality?: {
    amazonReadImports?: boolean;
    unmappedComponents: number;
    missingCosts: number;
    lastSync: string | null;
  };
};
export type CashEntry = {
  deleted?: boolean;
  id: string;
  date: string;
  name: string;
  amount: number;
  direction: "In" | "Out";
  category:
    | "Amazon payout"
    | "Investment"
    | "Expense"
    | "Goods purchase"
    | "Dividend"
    | "Opening balance"
    | "Adjustment";
  currency: Currency;
  marketplace: string;
  settlementId?: string;
};
export type Settlement = {
  id: string;
  reference: string;
  currency: Currency;
  marketplace: string;
  periodStart: string;
  periodEnd: string;
  expectedDate: string;
  expectedAmount: number;
  status: "Pending" | "Received";
  receivedDate?: string;
  receivedAmount?: number;
};
export type Filter = {
  start: string;
  end: string;
  currency: Currency;
  marketplace: string;
  search: string;
};
export type ReportKind =
  | "products"
  | "daily"
  | "ledger"
  | "orders"
  | "inventory"
  | "advertising"
  | "refunds"
  | "settlements"
  | "profit"
  | "cashflow"
  | "repricing"
  | "ppc-audit";
export type SavedReport = {
  id: string;
  name: string;
  kind: ReportKind;
  metrics: string[];
  filter: Filter;
};
