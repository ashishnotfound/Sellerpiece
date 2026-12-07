import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Request, Response } from "express";
import { sessionAccessToken } from "./sessions";
import { authenticatedActivity } from "./platform-observability";
import { loadAutomationAuthority } from "./automation-authority";
import { assertStagingEmail } from "./staging";
import { createCostLookup, type FinancialWorkspace } from "../src/domain/finance";
import { isAmazonReadImport } from "./amazon-import-provenance";
import { quotePostgrestValue } from "./records-pagination";
import type {
  Workspace,
  Currency,
  Product,
  Order,
  FinancialEvent,
  Expense,
  Campaign,
  PurchaseOrder,
  CashEntry,
  Settlement,
  SavedReport,
} from "../src/domain/types";
export function serviceClient() {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export type Identity = {
  email?: string;
  userId: string;
  tenantId: string;
  role: string;
  client: SupabaseClient;
};
export async function authenticate(
  req: Request,
  res: Response,
): Promise<Identity> {
  const bearer = await sessionAccessToken(req, res);
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw Object.assign(new Error("Supabase is not configured"), {
      status: 503,
    });
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(bearer);
  if (error || !data.user)
    throw Object.assign(new Error("Your session is invalid or expired"), {
      status: 401,
    });
  if (!data.user.email_confirmed_at)
    throw Object.assign(
      new Error("Verify your email before opening your workspace."),
      { status: 403 },
    );
  assertStagingEmail(data.user.email);
  const profile = await client
    .from("account_profiles")
    .select("approval,default_workspace")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data)
    throw Object.assign(new Error("Account session has expired"), {
      status: 401,
    });
  if (profile.data.approval !== "approved")
    throw Object.assign(new Error("Access to this account is suspended"), {
      status: 403,
    });
  let query = client
    .from("memberships")
    .select("tenant_id,role")
    .eq("user_id", data.user.id)
    .order("tenant_id");
  const selected = req.headers["x-tenant-id"] ?? profile.data.default_workspace;
  if (typeof selected === "string") query = query.eq("tenant_id", selected);
  const { data: members, error: memberError } = await query;
  if (memberError) throw memberError;
  if (!members?.length)
    throw Object.assign(
      new Error("No seller workspace has been provisioned for this account"),
      { status: 403 },
    );
  if (members.length > 1)
    throw Object.assign(
      new Error("Select a tenant with the X-Tenant-ID header"),
      { status: 409 },
    );
  await authenticatedActivity(data.user.id);
  return {
    client,
    email: data.user.email,
    userId: data.user.id,
    tenantId: members[0].tenant_id,
    role: members[0].role,
  };
}
export function requireWriter(identity: Identity) {
  if (!["owner", "admin"].includes(identity.role))
    throw Object.assign(
      new Error("This action requires an owner or admin role"),
      { status: 403 },
    );
}
export async function readRows<T>(
  client: SupabaseClient,
  table: string,
  tenantId: string,
  period?: { start: string; end: string },
  columns = "*",
  filters?: {
    equals?: Record<string, string>;
    atMost?: Record<string, string>;
    productIds?: { column: string; values: string[] };
  },
): Promise<T[]> {
  const pageSize = 1_000;
  const interactiveLimit = 10_000;
  const rows: T[] = [];
  for (let from = 0; from <= interactiveLimit; from += pageSize) {
    const size = Math.min(pageSize, interactiveLimit + 1 - from);
    let query = (
      table === "financial_events" && period
        ? client
            .rpc("financial_window", {
              p_tenant: tenantId,
              p_start: period.start,
              p_end: period.end,
            })
            .select(columns)
        : client.from(table).select(columns)
    )
      .eq("tenant_id", tenantId)
      .order("id")
      .range(from, from + size - 1);
    if (table === "financial_events")
      query = query.order("marketplace").order("source");
    if (table === "orders") query = query.order("marketplace");
    if (table === "raw_imports") query = query.order("provider");
    const dateColumn =
      table === "orders"
        ? "order_date"
        : table === "financial_events"
          ? "event_date"
          : null;
    if (dateColumn && period)
      query = query.gte(dateColumn, period.start).lte(dateColumn, period.end);
    for (const [column, value] of Object.entries(filters?.equals ?? {}))
      query = query.eq(column, value);
    for (const [column, value] of Object.entries(filters?.atMost ?? {}))
      query = query.lte(column, value);
    if (filters?.productIds) {
      const values = filters.productIds.values.map((value) =>
        /^[\w-]+$/.test(value) ? value : quotePostgrestValue(value),
      );
      query = query.filter(filters.productIds.column, "in", `(${values.join(",")})`);
    }
    const { data, error } = await query;
    if (error) throw error;
    if (rows.length + data.length > interactiveLimit) break;
    rows.push(...(data as T[]));
    if (data.length < size || from === interactiveLimit) return rows;
  }
  throw Object.assign(
    new Error(
      "This period exceeds the 10,000-record interactive limit. Select a shorter period or use the paginated records API.",
    ),
    { status: 413 },
  );
}
type WorkspacePeriod = { start: string; end: string };

function readData<T>(
  identity: Identity,
  table: string,
  period: WorkspacePeriod,
  filters?: Parameters<typeof readRows>[5],
) {
  return readRows<{ data: T }>(identity.client, table, identity.tenantId, period, "data", filters)
    .then((rows) => rows.map((row) => row.data));
}

export async function loadFinancialWorkspace(
  identity: Identity,
  period: WorkspacePeriod,
  scope?: { currency: Currency; marketplace?: string; products?: Product[] },
): Promise<FinancialWorkspace> {
  const productsInScope = scope?.products?.map((product) => product.id);
  const dimensions = (json = false) =>
    scope && {
      [json ? "data->>currency" : "currency"]: scope.currency,
      ...(scope.marketplace ? { [json ? "data->>marketplace" : "marketplace"]: scope.marketplace } : {}),
    };
  const productIds = (column: string) =>
    productsInScope && { column, values: productsInScope };
  const details = { equals: dimensions(), productIds: productIds("data->>productId") };
  const [products, orders, events, expenses, costs] = await Promise.all([
    scope?.products ?? readData<Product>(identity, "products", period, { equals: dimensions() }),
    readData<Order>(identity, "orders", period, details),
    readData<FinancialEvent>(identity, "financial_events", period, details),
    readData<Expense>(identity, "expenses", period, scope && {
      equals: dimensions(true),
      atMost: { "data->>date": period.end },
      productIds: productIds("data->>productId"),
    }),
    readRows<{
      product_id: string;
      effective_date: string;
      unit_cost: number;
      currency: "INR" | "USD";
      zero_reviewed_at?: string | null;
    }>(identity.client, "cost_history", identity.tenantId, undefined, "*", scope && {
      equals: { currency: scope.currency },
      atMost: { effective_date: period.end },
      productIds: productIds("product_id"),
    }),
  ]);
  return {
    mode: "live",
    tenantId: identity.tenantId,
    products,
    orders,
    events: events.map((event) => ({ ...event, tenantId: identity.tenantId })),
    expenses,
    costPeriods: costs.map((cost) => ({
      productId: cost.product_id,
      date: cost.effective_date,
      cost: cost.unit_cost,
      currency: cost.currency,
      reviewedZero: Boolean(cost.zero_reviewed_at),
    })),
  };
}

export async function loadLiveWorkspace(
  identity: Identity,
  selectedPeriod?: { start: string; end: string },
): Promise<Workspace> {
  const { client, tenantId } = identity;
  const today = new Date().toISOString().slice(0, 10);
  const period = selectedPeriod ?? {
    start: new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10),
    end: today,
  };
  const span = Math.max(
    30,
    Math.ceil((Date.parse(period.end) - Date.parse(period.start)) / 86400000) +
      1,
  );
  const readPeriod = {
    start: new Date(Date.parse(period.start) - span * 86400000)
      .toISOString()
      .slice(0, 10),
    end: period.end,
  };
  const read = <T>(table: string) => readData<T>(identity, table, readPeriod);
  const [
    financial,
    campaigns,
    purchaseOrders,
    dismissed,
    prefs,
    cashEntries,
    settlements,
    savedReports,
    automation,
    imports,
    jobs,
    account,
  ] = await Promise.all([
    loadFinancialWorkspace(identity, readPeriod),
    read<Campaign>("campaigns"),
    read<PurchaseOrder>("purchase_orders"),
    readRows<{ id: string }>(client, "dismissed_alerts", tenantId),
    client
      .from("preferences")
      .select("data")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    read<CashEntry>("cash_entries"),
    read<Settlement>("settlements"),
    read<SavedReport>("saved_reports"),
    loadAutomationAuthority(identity),
    readRows<{
      provider: string;
      import_version?: string;
      unmapped?: unknown[];
    }>(client, "raw_imports", tenantId, undefined,
      "provider,import_version:data->>importVersion,unmapped:data->unmapped"),
    client
      .from("sync_jobs")
      .select("finished_at")
      .eq("tenant_id", tenantId)
      .eq("status", "succeeded")
      .order("finished_at", { ascending: false })
      .limit(1),
    serviceClient().rpc("read_credential", { p_tenant: tenantId, p_provider: "sp" }),
  ]);
  if (prefs.error) throw prefs.error;
  if (jobs.error) throw jobs.error;
  // Return only non-secret identity metadata. Credential material never enters Workspace.
  if (account.error) throw account.error;
  const authorized = account.data?.[0];
  const costAt = createCostLookup(financial.costPeriods);
  return {
    ...financial,
    repricerAccount: authorized?.seller_id
      ? {
          sellerId: authorized.seller_id,
          marketplace: authorized.marketplace,
          revision: authorized.updated_at,
        }
      : undefined,
    version: 1,
    loadedPeriod: readPeriod,
    campaigns: campaigns.map((c) => ({
      ...c,
      daily: c.daily.filter(
        (d) => d.date >= readPeriod.start && d.date <= readPeriod.end,
      ),
    })),
    purchaseOrders,
    cashEntries,
    settlements,
    savedReports,
    automation: automation.state,
    automationV3: automation.versions,
    preferences: prefs.data?.data ?? {
      businessName: "Seller workspace",
      timezone: "Asia/Calcutta",
      lowStockDays: 30,
    },
    dismissedAlerts: dismissed.map((r) => r.id),
    updatedAt: jobs.data?.[0]?.finished_at ?? null,
    quality: {
      amazonReadImports: imports.some((r) =>
        isAmazonReadImport(r.provider, { importVersion: r.import_version }),
      ),
      unmappedComponents: imports.reduce(
        (n, r) => n + (r.unmapped?.length ?? 0),
        0,
      ),
      missingCosts: financial.products.filter((product) =>
        !costAt(product.id, product.currency, readPeriod.end),
      ).length,
      lastSync: jobs.data?.[0]?.finished_at ?? null,
    },
  };
}
export async function audit(
  identity: Identity,
  action: string,
  entity: string,
) {
  const { error } = await serviceClient().from("audit_logs").insert({
    tenant_id: identity.tenantId,
    actor_id: identity.userId,
    action,
    entity,
  });
  if (error) throw error;
}
