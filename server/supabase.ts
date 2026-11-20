import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Request, Response } from "express";
import { sessionAccessToken } from "./sessions";
import { authenticatedActivity } from "./platform-observability";
import { loadAutomationAuthority } from "./automation-authority";
import { assertStagingEmail } from "./staging";
import { isAmazonReadImport } from "./amazon-import-provenance";
import type {
  Workspace,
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
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 10000; from += 1000) {
    let query = (
      table === "financial_events" && period
        ? client
            .rpc("financial_window", {
              p_tenant: tenantId,
              p_start: period.start,
              p_end: period.end,
            })
            .select("*")
        : client.from(table).select("*")
    )
      .eq("tenant_id", tenantId)
      .order("id")
      .range(from, from + 999);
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
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < 1000) return rows;
  }
  throw Object.assign(
    new Error(
      "This period exceeds the 10,000-record interactive limit. Select a shorter period or use the paginated records API.",
    ),
    { status: 413 },
  );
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
  const read = <T>(table: string) =>
    readRows<{ id: string; data: T }>(client, table, tenantId, readPeriod).then(
      (rows) => rows.map((r) => r.data),
    );
  const [
    products,
    orders,
    events,
    expenses,
    campaigns,
    purchaseOrders,
    dismissed,
    prefs,
    cashEntries,
    settlements,
    savedReports,
    automation,
  ] = await Promise.all([
    read<Product>("products"),
    read<Order>("orders"),
    read<FinancialEvent>("financial_events"),
    read<Expense>("expenses"),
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
  ]);
  if (prefs.error) throw prefs.error;
  const imports = await readRows<{
    provider: string;
    data: { unmapped?: unknown[]; importVersion?: string };
  }>(client, "raw_imports", tenantId);
  const costs = await readRows<{
    product_id: string;
    effective_date: string;
    unit_cost: number;
    currency: "INR" | "USD";
    zero_reviewed_at: string | null;
  }>(client, "cost_history", tenantId);
  const jobs = await client
    .from("sync_jobs")
    .select("finished_at")
    .eq("tenant_id", tenantId)
    .eq("status", "succeeded")
    .order("finished_at", { ascending: false })
    .limit(1);
  if (jobs.error) throw jobs.error;
  // Return only non-secret identity metadata. Credential material never enters Workspace.
  const account = await serviceClient().rpc("read_credential", {
    p_tenant: tenantId,
    p_provider: "sp",
  });
  if (account.error) throw account.error;
  const authorized = account.data?.[0];
  return {
    repricerAccount: authorized?.seller_id
      ? {
          sellerId: authorized.seller_id,
          marketplace: authorized.marketplace,
          revision: authorized.updated_at,
        }
      : undefined,
    version: 1,
    mode: "live",
    loadedPeriod: readPeriod,
    tenantId,
    products,
    orders,
    events: events.map((e) => ({ ...e, tenantId })),
    expenses,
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
    costPeriods: costs.map((c) => ({
      productId: c.product_id,
      date: c.effective_date,
      cost: c.unit_cost,
      currency: c.currency,
      reviewedZero: Boolean(c.zero_reviewed_at),
    })),
    preferences: prefs.data?.data ?? {
      businessName: "Seller workspace",
      timezone: "Asia/Calcutta",
      lowStockDays: 30,
    },
    dismissedAlerts: dismissed.map((r) => r.id),
    updatedAt: jobs.data?.[0]?.finished_at ?? null,
    quality: {
      amazonReadImports: imports.some((r) =>
        isAmazonReadImport(r.provider, r.data),
      ),
      unmappedComponents: imports.reduce(
        (n, r) => n + (r.data.unmapped?.length ?? 0),
        0,
      ),
      missingCosts: products.filter((p) => {
        const latest = costs.filter((c) => c.product_id === p.id &&
          c.currency === p.currency && c.effective_date <= readPeriod.end)
          .sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0];
        return !latest || (latest.unit_cost === 0 && !latest.zero_reviewed_at);
      }).length,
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
