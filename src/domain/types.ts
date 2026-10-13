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
export type Product = {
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
  fulfillment: "FBA" | "Easy Ship" | "FBM";
  payment: "Prepaid" | "COD";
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
  version: 1;
  mode: "fixture" | "live";
  tenantId: string;
  products: Product[];
  orders: Order[];
  events: FinancialEvent[];
  expenses: Expense[];
  campaigns: Campaign[];
  purchaseOrders: PurchaseOrder[];
  costPeriods?: {
    productId: string;
    date: string;
    cost: number;
    currency: Currency;
  }[];
  preferences: { businessName: string; lowStockDays: number; timezone: string };
  dismissedAlerts: string[];
  updatedAt: string | null;
  quality?: {
    unmappedComponents: number;
    missingCosts: number;
    lastSync: string | null;
  };
};
export type Filter = {
  start: string;
  end: string;
  currency: Currency;
  marketplace: string;
  search: string;
};
