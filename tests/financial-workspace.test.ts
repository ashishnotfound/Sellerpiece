import { createClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { loadFinancialWorkspace } from "../server/supabase";

afterEach(() => vi.unstubAllEnvs());

it("hydrates only tenant financial inputs and preserves reviewed-zero cost provenance", async () => {
  vi.stubEnv("SUPABASE_URL", undefined);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
  const tenantId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const period = { start: "2026-11-01", end: "2026-11-30" };
  const reviewedCost = {
    product_id: "reviewed",
    effective_date: "2026-01-01",
    unit_cost: 0,
    currency: "INR",
    zero_reviewed_at: "2026-01-02T00:00:00Z",
  };
  const records: Record<string, unknown[]> = {
    products: [{ id: "reviewed", data: { id: "reviewed" } }],
    orders: [],
    "rpc/financial_window": [{ id: "event", data: { id: "event" } }],
    expenses: [],
    cost_history: [
      reviewedCost,
      { ...reviewedCost, product_id: "unknown", zero_reviewed_at: null },
    ],
  };
  const requests: string[] = [];
  const client = createClient("http://127.0.0.1:54321", "local-test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const resource = url.pathname.slice("/rest/v1/".length);
        expect(url.searchParams.get("tenant_id")).toBe(`eq.${tenantId}`);
        expect(resource in records).toBe(true);
        requests.push(resource);
        return Response.json(records[resource]);
      },
    },
  });

  const workspace = await loadFinancialWorkspace(
    { client, tenantId, userId: "user", role: "owner" },
    period,
  );

  expect(requests.sort()).toEqual(Object.keys(records).sort());
  expect(workspace.products).toEqual([{ id: "reviewed" }]);
  expect(workspace.events).toEqual([{ id: "event", tenantId }]);
  expect(workspace.costPeriods).toEqual([
    {
      productId: "reviewed",
      date: "2026-01-01",
      currency: "INR",
      cost: 0,
      reviewedZero: true,
    },
    {
      productId: "unknown",
      date: "2026-01-01",
      currency: "INR",
      cost: 0,
      reviewedZero: false,
    },
  ]);
});
